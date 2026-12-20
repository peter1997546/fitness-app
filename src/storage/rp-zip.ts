import { inflateSync } from "fflate";

export type ByteReader = {
  readonly size: number;
  read(offset: number, length: number): Uint8Array;
};

const EOCD_SIG = 0x06054b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;
const ZIP64_EXTRA_ID = 0x0001;
const SCAN = 65536 + 22;
const SENTINEL16 = 0xffff;
const SENTINEL32 = 0xffffffff;

type Directory = {
  readonly offset: number;
  readonly size: number;
  readonly count: number;
};

type Entry = {
  readonly method: number;
  readonly flags: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localOffset: number;
};

const text = new TextDecoder();

export function readRpManifest(reader: ByteReader): Uint8Array | null {
  return readNamed(reader, "manifest.json");
}

export function readRpPhoto(
  reader: ByteReader,
  fileName: string,
): Uint8Array | null {
  return readNamed(reader, `photos/${fileName}`);
}

function readNamed(reader: ByteReader, name: string): Uint8Array | null {
  const directory = locateDirectory(reader);
  if (!directory) return null;
  const entry = findEntry(reader, directory, name);
  if (
    !entry ||
    (entry.flags & 1) !== 0 ||
    (entry.method !== 0 && entry.method !== 8)
  )
    return null;
  return readPayload(reader, entry);
}

function locateDirectory(reader: ByteReader): Directory | null {
  if (reader.size < 22) return null;
  const scan = Math.min(reader.size, SCAN);
  const tailOffset = reader.size - scan;
  const tail = readAt(reader, tailOffset, scan);
  if (!tail) return null;
  for (let index = tail.length - 22; index >= 0; index -= 1) {
    if (u32(tail, index) !== EOCD_SIG) continue;
    const commentLength = u16(tail, index + 20);
    if (commentLength === null) continue;
    if (tailOffset + index + 22 + commentLength !== reader.size) continue;
    return directoryFromEocd(reader, tail, index, tailOffset);
  }
  return null;
}

function eocdFields(
  tail: Uint8Array,
  index: number,
): { entries: number; size: number; offset: number } | null {
  const entries = u16(tail, index + 10);
  const size = u32(tail, index + 12);
  const offset = u32(tail, index + 16);
  if (entries === null || size === null || offset === null) return null;
  return { entries, size, offset };
}

function classicDirectory(fields: {
  entries: number;
  size: number;
  offset: number;
}): boolean {
  return (
    fields.entries !== SENTINEL16 &&
    fields.size !== SENTINEL32 &&
    fields.offset !== SENTINEL32
  );
}

function zip64Directory(
  fields: { entries: number; size: number; offset: number },
  zip64: Directory,
): Directory {
  return {
    offset: fields.offset === SENTINEL32 ? zip64.offset : fields.offset,
    size: fields.size === SENTINEL32 ? zip64.size : fields.size,
    count: fields.entries === SENTINEL16 ? zip64.count : fields.entries,
  };
}

function directoryFromEocd(
  reader: ByteReader,
  tail: Uint8Array,
  index: number,
  tailOffset: number,
): Directory | null {
  const fields = eocdFields(tail, index);
  if (!fields) return null;
  if (classicDirectory(fields)) {
    return { offset: fields.offset, size: fields.size, count: fields.entries };
  }
  const zip64 = readZip64(reader, tailOffset + index);
  if (!zip64) return null;
  return zip64Directory(fields, zip64);
}

function readZip64(reader: ByteReader, eocdOffset: number): Directory | null {
  if (eocdOffset < 20) return null;
  const locator = readAt(reader, eocdOffset - 20, 20);
  if (!locator || u32(locator, 0) !== ZIP64_LOCATOR_SIG) return null;
  const eocd64Offset = u64(locator, 8);
  if (eocd64Offset === null) return null;
  const header = readAt(reader, eocd64Offset, 56);
  if (!header || u32(header, 0) !== ZIP64_EOCD_SIG) return null;
  const count = u64(header, 32);
  const size = u64(header, 40);
  const offset = u64(header, 48);
  if (count === null || size === null || offset === null) return null;
  return { offset, size, count };
}

type CentralHeader = {
  flags: number;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  nameLength: number;
  extraLength: number;
  commentLength: number;
  localOffset: number;
};

function readCentralHeader(
  central: Uint8Array,
  cursor: number,
): CentralHeader | null {
  if (u32(central, cursor) !== CENTRAL_SIG) return null;
  const flags = u16(central, cursor + 8);
  const method = u16(central, cursor + 10);
  const compressedSize = u32(central, cursor + 20);
  const uncompressedSize = u32(central, cursor + 24);
  const nameLength = u16(central, cursor + 28);
  const extraLength = u16(central, cursor + 30);
  const commentLength = u16(central, cursor + 32);
  const localOffset = u32(central, cursor + 42);
  if (
    flags === null ||
    method === null ||
    compressedSize === null ||
    uncompressedSize === null ||
    nameLength === null ||
    extraLength === null ||
    commentLength === null ||
    localOffset === null
  ) {
    return null;
  }
  return {
    flags,
    method,
    compressedSize,
    uncompressedSize,
    nameLength,
    extraLength,
    commentLength,
    localOffset,
  };
}

function headerNeedsZip64(header: CentralHeader): boolean {
  return (
    header.compressedSize === SENTINEL32 ||
    header.uncompressedSize === SENTINEL32 ||
    header.localOffset === SENTINEL32
  );
}

function applyZip64(
  central: Uint8Array,
  extraStart: number,
  header: CentralHeader,
): CentralHeader | null {
  if (!headerNeedsZip64(header)) return header;
  const extra = zip64Sizes(
    central.subarray(extraStart, extraStart + header.extraLength),
    {
      uncompressed: header.uncompressedSize === SENTINEL32,
      compressed: header.compressedSize === SENTINEL32,
      offset: header.localOffset === SENTINEL32,
    },
  );
  if (!extra) return null;
  return {
    ...header,
    uncompressedSize: extra.uncompressed ?? header.uncompressedSize,
    compressedSize: extra.compressed ?? header.compressedSize,
    localOffset: extra.offset ?? header.localOffset,
  };
}

function entryFromHeader(header: CentralHeader): Entry {
  return {
    method: header.method,
    flags: header.flags,
    compressedSize: header.compressedSize,
    uncompressedSize: header.uncompressedSize,
    localOffset: header.localOffset,
  };
}

function findEntry(
  reader: ByteReader,
  directory: Directory,
  name: string,
): Entry | null {
  const central = readAt(reader, directory.offset, directory.size);
  if (!central) return null;
  let cursor = 0;
  let seen = 0;
  while (seen < directory.count && cursor + 46 <= central.length) {
    const raw = readCentralHeader(central, cursor);
    if (!raw) return null;
    const nameStart = cursor + 46;
    const extraStart = nameStart + raw.nameLength;
    const next = extraStart + raw.extraLength + raw.commentLength;
    if (next > central.length) return null;
    const header = applyZip64(central, extraStart, raw);
    if (!header) return null;
    const entryName = text.decode(
      central.subarray(nameStart, nameStart + header.nameLength),
    );
    if (entryName === name) return entryFromHeader(header);
    cursor = next;
    seen += 1;
  }
  return null;
}

function takeZip64Value(
  extra: Uint8Array,
  point: number,
  needed: boolean,
): { value?: number; point: number } | null {
  if (!needed) return { point };
  const value = u64(extra, point);
  if (value === null) return null;
  return { value, point: point + 8 };
}

function zip64ExtraSizes(
  extra: Uint8Array,
  start: number,
  end: number,
  need: { uncompressed: boolean; compressed: boolean; offset: boolean },
): { uncompressed?: number; compressed?: number; offset?: number } | null {
  let point = start;
  const sizes: {
    uncompressed?: number;
    compressed?: number;
    offset?: number;
  } = {};
  const uncompressed = takeZip64Value(extra, point, need.uncompressed);
  if (!uncompressed) return null;
  if (uncompressed.value !== undefined) sizes.uncompressed = uncompressed.value;
  point = uncompressed.point;
  const compressed = takeZip64Value(extra, point, need.compressed);
  if (!compressed) return null;
  if (compressed.value !== undefined) sizes.compressed = compressed.value;
  point = compressed.point;
  const offset = takeZip64Value(extra, point, need.offset);
  if (!offset) return null;
  if (offset.value !== undefined) sizes.offset = offset.value;
  point = offset.point;
  if (point > end) return null;
  return sizes;
}

function zip64Sizes(
  extra: Uint8Array,
  need: { uncompressed: boolean; compressed: boolean; offset: boolean },
): { uncompressed?: number; compressed?: number; offset?: number } | null {
  let cursor = 0;
  while (cursor + 4 <= extra.length) {
    const id = u16(extra, cursor);
    const size = u16(extra, cursor + 2);
    if (id === null || size === null) return null;
    const start = cursor + 4;
    const end = start + size;
    if (end > extra.length) return null;
    if (id === ZIP64_EXTRA_ID) {
      return zip64ExtraSizes(extra, start, end, need);
    }
    cursor = end;
  }
  return null;
}

function readPayload(reader: ByteReader, entry: Entry): Uint8Array | null {
  const header = readAt(reader, entry.localOffset, 30);
  if (!header || u32(header, 0) !== LOCAL_SIG) return null;
  const nameLength = u16(header, 26);
  const extraLength = u16(header, 28);
  if (nameLength === null || extraLength === null) return null;
  const payload = readAt(
    reader,
    entry.localOffset + 30 + nameLength + extraLength,
    entry.compressedSize,
  );
  if (!payload) return null;
  if (entry.method === 0) {
    if (payload.length !== entry.uncompressedSize) return null;
    return new Uint8Array(payload);
  }
  try {
    const inflated = inflateSync(payload.slice());
    if (inflated.length !== entry.uncompressedSize) return null;
    return inflated;
  } catch {
    return null;
  }
}

function readAt(
  reader: ByteReader,
  offset: number,
  length: number,
): Uint8Array | null {
  if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length))
    return null;
  if (
    offset < 0 ||
    length < 0 ||
    offset > reader.size ||
    length > reader.size - offset
  )
    return null;
  const bytes = reader.read(offset, length);
  if (bytes.length !== length) return null;
  return bytes;
}

function u16(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 2 > bytes.length) return null;
  return new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).getUint16(offset, true);
}

function u32(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 4 > bytes.length) return null;
  return new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).getUint32(offset, true);
}

function u64(bytes: Uint8Array, offset: number): number | null {
  if (offset < 0 || offset + 8 > bytes.length) return null;
  const value = new DataView(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength,
  ).getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(value);
}
