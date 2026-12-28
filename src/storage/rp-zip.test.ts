import assert from "node:assert/strict";
import { test } from "node:test";
import { crc32, deflateRawSync } from "node:zlib";
import { readRpManifest, readRpPhoto, type ByteReader } from "./rp-zip";

type Source = {
  name: string;
  data: Uint8Array;
  method: 0 | 8 | 12;
  flags?: number;
  zeroLocalSizes?: boolean;
  localExtra?: Uint8Array;
  extra?: Uint8Array;
  comment?: Uint8Array;
};

type Payload = { name: string; start: number; length: number };

function text(value: string): Uint8Array {
  return new Uint8Array(Buffer.from(value));
}

function assertBytes(actual: Uint8Array | null, expected: Uint8Array): void {
  assert.ok(actual);
  assert.equal(actual.byteLength, expected.byteLength);
  assert.equal(Buffer.compare(actual, expected), 0);
}

function le16(value: number): Buffer {
  const bytes = Buffer.alloc(2);
  bytes.writeUInt16LE(value);
  return bytes;
}

function le32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32LE(value);
  return bytes;
}

function le64(value: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeBigUInt64LE(BigInt(value));
  return bytes;
}

function prepare(
  source: Source,
): Source & { compressed: Uint8Array; crc: number } {
  const compressed =
    source.method === 8 ? deflateRawSync(source.data) : source.data;
  return { ...source, compressed, crc: crc32(source.data) };
}

function archive(sources: readonly Source[]): {
  bytes: Uint8Array;
  payloads: Payload[];
} {
  const entries = sources.map(prepare);
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  const payloads: Payload[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name);
    const flags = entry.flags ?? 0;
    const zero = entry.zeroLocalSizes === true;
    const localExtra = Buffer.from(entry.localExtra ?? []);
    const extra = Buffer.from(entry.extra ?? []);
    const comment = Buffer.from(entry.comment ?? []);
    const local = Buffer.concat([
      le32(0x04034b50),
      le16(20),
      le16(flags),
      le16(entry.method),
      le16(0),
      le16(0),
      le32(zero ? 0 : entry.crc),
      le32(zero ? 0 : entry.compressed.length),
      le32(zero ? 0 : entry.data.length),
      le16(name.length),
      le16(localExtra.length),
      name,
      localExtra,
      entry.compressed,
    ]);
    locals.push(local);
    payloads.push({
      name: entry.name,
      start: offset + 30 + name.length + localExtra.length,
      length: entry.compressed.length,
    });
    central.push(
      Buffer.concat([
        le32(0x02014b50),
        le16(20),
        le16(20),
        le16(flags),
        le16(entry.method),
        le16(0),
        le16(0),
        le32(entry.crc),
        le32(entry.compressed.length),
        le32(entry.data.length),
        le16(name.length),
        le16(extra.length),
        le16(comment.length),
        le16(0),
        le16(0),
        le32(0),
        le32(offset),
        name,
        extra,
        comment,
      ]),
    );
    offset += local.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.concat([
    le32(0x06054b50),
    le16(0),
    le16(0),
    le16(entries.length),
    le16(entries.length),
    le32(directory.length),
    le32(offset),
    le16(0),
  ]);
  return { bytes: Buffer.concat([...locals, directory, end]), payloads };
}

function zip64Manifest(data: Uint8Array): Uint8Array {
  const name = Buffer.from("manifest.json");
  const checksum = crc32(data);
  const local = Buffer.concat([
    le32(0x04034b50),
    le16(45),
    le16(0),
    le16(0),
    le16(0),
    le16(0),
    le32(checksum),
    le32(data.length),
    le32(data.length),
    le16(name.length),
    le16(0),
    name,
    data,
  ]);
  const extra = Buffer.concat([
    le16(1),
    le16(24),
    le64(data.length),
    le64(data.length),
    le64(0),
  ]);
  const central = Buffer.concat([
    le32(0x02014b50),
    le16(45),
    le16(45),
    le16(0),
    le16(0),
    le16(0),
    le16(0),
    le32(checksum),
    le32(0xffffffff),
    le32(0xffffffff),
    le16(name.length),
    le16(extra.length),
    le16(0),
    le16(0),
    le16(0),
    le32(0),
    le32(0xffffffff),
    name,
    extra,
  ]);
  const eocd64Offset = local.length + central.length;
  const eocd64 = Buffer.concat([
    le32(0x06064b50),
    le64(44),
    le16(45),
    le16(45),
    le32(0),
    le32(0),
    le64(1),
    le64(1),
    le64(central.length),
    le64(local.length),
  ]);
  const locator = Buffer.concat([
    le32(0x07064b50),
    le32(0),
    le64(eocd64Offset),
    le32(1),
  ]);
  const end = Buffer.concat([
    le32(0x06054b50),
    le16(0),
    le16(0),
    le16(0xffff),
    le16(0xffff),
    le32(0xffffffff),
    le32(0xffffffff),
    le16(0),
  ]);
  return Buffer.concat([local, central, eocd64, locator, end]);
}

function tracked(bytes: Uint8Array): {
  reader: ByteReader;
  readBytes: number;
  covers: (start: number, length: number) => boolean;
} {
  const reads: { offset: number; length: number }[] = [];
  return {
    reader: {
      size: bytes.length,
      read(offset, length) {
        reads.push({ offset, length });
        return bytes.subarray(offset, offset + length);
      },
    },
    get readBytes() {
      return reads.reduce((sum, read) => sum + read.length, 0);
    },
    covers(start, length) {
      const end = start + length;
      return reads.some(
        (read) => read.offset < end && start < read.offset + read.length,
      );
    },
  };
}

void test("a deflated manifest and a stored photo are read without the unused entry", () => {
  const manifest = text('{"format":1,"exercises":[],"gyms":[]}');
  const photo = Uint8Array.from([1, 2, 3, 4, 9]);
  const unused = new Uint8Array(96 * 1024);
  unused.fill(7);
  const built = archive([
    { name: "unused.bin", data: unused, method: 0 },
    { name: "manifest.json", data: manifest, method: 8 },
    { name: "photos/a.jpg", data: photo, method: 0 },
  ]);
  const unusedPayload = built.payloads.find(
    (item) => item.name === "unused.bin",
  );
  if (!unusedPayload) throw new Error("unused");
  const manifestRead = tracked(built.bytes);
  assertBytes(readRpManifest(manifestRead.reader), manifest);
  assert.equal(manifestRead.covers(unusedPayload.start, 4096), false);
  assert.ok(manifestRead.readBytes < built.bytes.length);

  const photoRead = tracked(built.bytes);
  assertBytes(readRpPhoto(photoRead.reader, "a.jpg"), photo);
  assert.equal(readRpPhoto(photoRead.reader, "missing.jpg"), null);
  assert.equal(photoRead.covers(unusedPayload.start, 4096), false);
});

void test("a data descriptor still uses the central directory sizes", () => {
  const manifest = text("descriptor");
  const built = archive([
    {
      name: "manifest.json",
      data: manifest,
      method: 8,
      flags: 0x0008,
      zeroLocalSizes: true,
    },
  ]);
  assertBytes(readRpManifest(tracked(built.bytes).reader), manifest);
});

void test("zip64 sentinels still return the manifest", () => {
  const manifest = text("zip64");
  assertBytes(
    readRpManifest(tracked(zip64Manifest(manifest)).reader),
    manifest,
  );
});

void test("encrypted and unsupported methods return null", () => {
  const data = text("secret");
  const encrypted = archive([
    { name: "manifest.json", data, method: 0, flags: 0x0001 },
  ]);
  const other = archive([{ name: "manifest.json", data, method: 12 }]);
  assert.equal(readRpManifest(tracked(encrypted.bytes).reader), null);
  assert.equal(readRpManifest(tracked(other.bytes).reader), null);
});

void test("a truncated tail returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const chopped = built.bytes.subarray(0, built.bytes.length - 10);
  assert.equal(readRpManifest(tracked(chopped).reader), null);
  assert.equal(readRpManifest(tracked(new Uint8Array(10)).reader), null);
});

void test("a short directory, a bad local header, and a size mismatch return null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const shortRead: ByteReader = {
    size: built.bytes.length,
    read(offset, length) {
      return built.bytes.subarray(offset, offset + Math.max(0, length - 1));
    },
  };
  assert.equal(readRpManifest(shortRead), null);

  const badLocal = Uint8Array.from(built.bytes);
  badLocal[0] = 0;
  assert.equal(readRpManifest(tracked(badLocal).reader), null);

  const truncatedLocal = built.bytes.subarray(0, 20);
  const fake: ByteReader = {
    size: built.bytes.length,
    read(offset, length) {
      if (offset === 0) return truncatedLocal.subarray(0, length);
      return built.bytes.subarray(offset, offset + length);
    },
  };
  assert.equal(readRpManifest(fake), null);

  const deflated = archive([
    { name: "manifest.json", data: text("manifest-bytes"), method: 8 },
  ]);
  const broken = Uint8Array.from(deflated.bytes);
  const payload = deflated.payloads[0];
  if (!payload) throw new Error("payload");
  broken[payload.start] = (broken[payload.start] ?? 0) ^ 0xff;
  assert.equal(readRpManifest(tracked(broken).reader), null);
});

void test("a comment that does not end at the file size is ignored", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const padded = new Uint8Array(built.bytes.length + 4);
  padded.set(built.bytes);
  assert.equal(readRpManifest(tracked(padded).reader), null);
});

void test("a central directory that ends inside a header returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const cut = Uint8Array.from(built.bytes);
  const eocd = cut.length - 22;
  cut[eocd + 12] = 20;
  cut[eocd + 13] = 0;
  cut[eocd + 14] = 0;
  cut[eocd + 15] = 0;
  assert.equal(readRpManifest(tracked(cut).reader), null);
});

void test("a stored payload shorter than its declared size returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const reader: ByteReader = {
    size: built.bytes.length,
    read(offset, length) {
      const slice = built.bytes.subarray(offset, offset + length);
      if (offset > 0 && length > 4 && slice.length === length) {
        return slice.subarray(0, length - 1);
      }
      return slice;
    },
  };
  assert.equal(readRpManifest(reader), null);
});

void test("a zip64 size past the safe integer range returns null", () => {
  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  const smashed = Uint8Array.from(full);
  const header = smashed.length - 22 - 20 - 56;
  smashed.fill(0xff, header + 32, header + 40);
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});

void test("a reader that returns a short tail cannot find the directory", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const reader: ByteReader = {
    size: built.bytes.length,
    read(offset, length) {
      if (offset + length === built.bytes.length) {
        return built.bytes.subarray(offset, offset + length - 1);
      }
      return built.bytes.subarray(offset, offset + length);
    },
  };
  assert.equal(readRpManifest(reader), null);
});

void test("a zip64 locator that is missing or truncated returns null", () => {
  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  assert.equal(
    readRpManifest(tracked(full.subarray(0, full.length - 30)).reader),
    null,
  );
  const smashed = Uint8Array.from(full);
  const locator = smashed.length - 22 - 20;
  smashed[locator] = 0;
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});

void test("zip64 can replace only the offset, only the size, or only the count", () => {
  const manifest = text("zip64-part");
  for (const mode of ["offset", "size", "count"] as const) {
    assertBytes(
      readRpManifest(tracked(zip64Partial(manifest, mode)).reader),
      manifest,
    );
  }
});

void test("a zip64 directory with a bad header or a short extra field returns null", () => {
  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  const badHeader = Uint8Array.from(full);
  const header = badHeader.length - 22 - 20 - 56;
  badHeader[header] = 0;
  assert.equal(readRpManifest(tracked(badHeader).reader), null);

  const shortExtra = Uint8Array.from(full);
  const central = manifestLocalLength(manifest);
  shortExtra[central + 30] = 4;
  shortExtra[central + 31] = 0;
  assert.equal(readRpManifest(tracked(shortExtra).reader), null);
});

void test("a truncated central header and a zip64 extra without the zip64 id return null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const cut = Uint8Array.from(built.bytes);
  const eocd = cut.length - 22;
  cut[eocd + 12] = 10;
  cut[eocd + 13] = 0;
  cut[eocd + 14] = 0;
  cut[eocd + 15] = 0;
  assert.equal(readRpManifest(tracked(cut).reader), null);

  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  const smashed = Uint8Array.from(full);
  const central = manifestLocalLength(manifest);
  smashed[central + 46 + "manifest.json".length] = 2;
  smashed[central + 47 + "manifest.json".length] = 0;
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});

void test("a central header with the wrong signature returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const smashed = Uint8Array.from(built.bytes);
  const central = built.payloads[0];
  if (!central) throw new Error("payload");
  const directory = central.start + central.length;
  smashed[directory] = 0;
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});

void test("a deflated payload whose inflated length disagrees returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest-bytes"), method: 8 },
  ]);
  const smashed = Uint8Array.from(built.bytes);
  const central = built.payloads[0];
  if (!central) throw new Error("payload");
  const directory = central.start + central.length;
  smashed[directory + 24] = 1;
  smashed[directory + 25] = 0;
  smashed[directory + 26] = 0;
  smashed[directory + 27] = 0;
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});

function manifestLocalLength(data: Uint8Array): number {
  return 30 + "manifest.json".length + data.length;
}

function zip64OneSize(
  data: Uint8Array,
  field: "compressed" | "uncompressed",
): Uint8Array {
  const name = Buffer.from("manifest.json");
  const checksum = crc32(data);
  const local = Buffer.concat([
    le32(0x04034b50),
    le16(45),
    le16(0),
    le16(0),
    le16(0),
    le16(0),
    le32(checksum),
    le32(data.length),
    le32(data.length),
    le16(name.length),
    le16(0),
    name,
    data,
  ]);
  const extra = Buffer.concat([le16(1), le16(8), le64(data.length)]);
  const central = Buffer.concat([
    le32(0x02014b50),
    le16(45),
    le16(45),
    le16(0),
    le16(0),
    le16(0),
    le16(0),
    le32(checksum),
    le32(field === "compressed" ? 0xffffffff : data.length),
    le32(field === "uncompressed" ? 0xffffffff : data.length),
    le16(name.length),
    le16(extra.length),
    le16(0),
    le16(0),
    le16(0),
    le32(0),
    le32(0),
    name,
    extra,
  ]);
  const eocd64Offset = local.length + central.length;
  const eocd64 = Buffer.concat([
    le32(0x06064b50),
    le64(44),
    le16(45),
    le16(45),
    le32(0),
    le32(0),
    le64(1),
    le64(1),
    le64(central.length),
    le64(local.length),
  ]);
  const locator = Buffer.concat([
    le32(0x07064b50),
    le32(0),
    le64(eocd64Offset),
    le32(1),
  ]);
  const end = Buffer.concat([
    le32(0x06054b50),
    le16(0),
    le16(0),
    le16(1),
    le16(1),
    le32(central.length),
    le32(local.length),
    le16(0),
  ]);
  return Uint8Array.from(Buffer.concat([local, central, eocd64, locator, end]));
}

function zip64Partial(
  data: Uint8Array,
  mode: "offset" | "size" | "count",
): Uint8Array {
  const name = Buffer.from("manifest.json");
  const checksum = crc32(data);
  const local = Buffer.concat([
    le32(0x04034b50),
    le16(45),
    le16(0),
    le16(0),
    le16(0),
    le16(0),
    le32(checksum),
    le32(data.length),
    le32(data.length),
    le16(name.length),
    le16(0),
    name,
    data,
  ]);
  const extraParts = [le16(1), le16(mode === "size" ? 16 : 8)];
  if (mode === "size") {
    extraParts.push(le64(data.length), le64(data.length));
  } else if (mode === "offset") {
    extraParts.push(le64(0));
  }
  const extra = mode === "count" ? Buffer.alloc(0) : Buffer.concat(extraParts);
  const central = Buffer.concat([
    le32(0x02014b50),
    le16(45),
    le16(45),
    le16(0),
    le16(0),
    le16(0),
    le16(0),
    le32(checksum),
    le32(mode === "size" ? 0xffffffff : data.length),
    le32(mode === "size" ? 0xffffffff : data.length),
    le16(name.length),
    le16(extra.length),
    le16(0),
    le16(0),
    le16(0),
    le32(0),
    le32(mode === "offset" ? 0xffffffff : 0),
    name,
    extra,
  ]);
  const eocd64Offset = local.length + central.length;
  const eocd64 = Buffer.concat([
    le32(0x06064b50),
    le64(44),
    le16(45),
    le16(45),
    le32(0),
    le32(0),
    le64(1),
    le64(1),
    le64(central.length),
    le64(local.length),
  ]);
  const locator = Buffer.concat([
    le32(0x07064b50),
    le32(0),
    le64(eocd64Offset),
    le32(1),
  ]);
  const end = Buffer.concat([
    le32(0x06054b50),
    le16(0),
    le16(0),
    le16(mode === "count" ? 0xffff : 1),
    le16(mode === "count" ? 0xffff : 1),
    le32(0xffffffff),
    le32(0xffffffff),
    le16(0),
  ]);
  return Buffer.concat([local, central, eocd64, locator, end]);
}

void test("zip64 and truncated readers cover the remaining directory misses", () => {
  const tiny = Buffer.alloc(22);
  tiny.writeUInt32LE(0x06054b50, 0);
  tiny.writeUInt16LE(0xffff, 8);
  tiny.writeUInt16LE(0xffff, 10);
  tiny.writeUInt32LE(0xffffffff, 12);
  tiny.writeUInt32LE(0xffffffff, 16);
  assert.equal(readRpManifest(tracked(tiny).reader), null);

  const manifest = text("zip64-mix");
  const mixed = zip64Partial(manifest, "size");
  const mixedOffset = Uint8Array.from(mixed);
  const eocd = mixedOffset.length - 22;
  const centralOffset = 30 + "manifest.json".length + manifest.length;
  mixedOffset[eocd + 16] = centralOffset & 0xff;
  mixedOffset[eocd + 17] = (centralOffset >> 8) & 0xff;
  mixedOffset[eocd + 18] = (centralOffset >> 16) & 0xff;
  mixedOffset[eocd + 19] = (centralOffset >> 24) & 0xff;
  assertBytes(readRpManifest(tracked(mixedOffset).reader), manifest);

  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const overflow = Uint8Array.from(built.bytes);
  const payload = built.payloads[0];
  if (!payload) throw new Error("payload");
  const directory = payload.start + payload.length;
  overflow[directory + 28] = 200;
  overflow[directory + 29] = 0;
  assert.equal(readRpManifest(tracked(overflow).reader), null);

  const storedMismatch = Uint8Array.from(built.bytes);
  storedMismatch[directory + 24] = 1;
  storedMismatch[directory + 25] = 0;
  storedMismatch[directory + 26] = 0;
  storedMismatch[directory + 27] = 0;
  assert.equal(readRpManifest(tracked(storedMismatch).reader), null);

  const farLocal = Uint8Array.from(built.bytes);
  farLocal[directory + 42] = 255;
  farLocal[directory + 43] = 255;
  farLocal[directory + 44] = 0;
  farLocal[directory + 45] = 0;
  assert.equal(readRpManifest(tracked(farLocal).reader), null);

  const shortLocal: ByteReader = {
    size: built.bytes.length,
    read(offset, length) {
      if (offset === 0) return built.bytes.subarray(0, Math.min(length, 28));
      return built.bytes.subarray(offset, offset + length);
    },
  };
  assert.equal(readRpManifest(shortLocal), null);

  const zip64 = zip64Manifest(text("zip64"));
  const shortExtra = Uint8Array.from(zip64);
  const central = 30 + "manifest.json".length + "zip64".length;
  shortExtra[central + 30] = 12;
  shortExtra[central + 31] = 0;
  assert.equal(readRpManifest(tracked(shortExtra).reader), null);

  const truncatedZip64Value = Uint8Array.from(zip64);
  truncatedZip64Value[central + 30] = 10;
  truncatedZip64Value[central + 31] = 0;
  assert.equal(readRpManifest(tracked(truncatedZip64Value).reader), null);

  const extraNoHeader = Uint8Array.from(zip64);
  extraNoHeader[central + 30] = 2;
  extraNoHeader[central + 31] = 0;
  extraNoHeader[central + 46 + "manifest.json".length] = 1;
  extraNoHeader[central + 47 + "manifest.json".length] = 0;
  assert.equal(readRpManifest(tracked(extraNoHeader).reader), null);

  const pointPast = Uint8Array.from(zip64);
  pointPast[central + 30] = 20;
  pointPast[central + 31] = 0;
  pointPast[central + 48 + "manifest.json".length] = 8;
  pointPast[central + 49 + "manifest.json".length] = 0;
  assert.equal(readRpManifest(tracked(pointPast).reader), null);

  const compressedOnly = zip64Partial(manifest, "offset");
  const compressedSentinel = Uint8Array.from(compressedOnly);
  const compressedCentral = 30 + "manifest.json".length + manifest.length;
  compressedSentinel[compressedCentral + 20] = 0xff;
  compressedSentinel[compressedCentral + 21] = 0xff;
  compressedSentinel[compressedCentral + 22] = 0xff;
  compressedSentinel[compressedCentral + 23] = 0xff;
  compressedSentinel[compressedCentral + 30] = 16;
  compressedSentinel[compressedCentral + 31] = 0;
  assert.equal(readRpManifest(tracked(compressedSentinel).reader), null);

  const locatorHuge = Uint8Array.from(zip64);
  const locator = locatorHuge.length - 22 - 20;
  locatorHuge.fill(0xff, locator + 8, locator + 16);
  assert.equal(readRpManifest(tracked(locatorHuge).reader), null);
});

void test("zip64 readers cover leftover size, extra, and payload misses", () => {
  const manifest = text("zip64-offset");
  assertBytes(
    readRpManifest(tracked(zip64Partial(manifest, "offset")).reader),
    manifest,
  );
  assertBytes(
    readRpManifest(tracked(zip64Partial(manifest, "count")).reader),
    manifest,
  );
  const sized = Uint8Array.from(zip64Partial(manifest, "offset"));
  const eocd = sized.length - 22;
  const centralSize = 46 + "manifest.json".length + 12;
  sized[eocd + 12] = centralSize & 0xff;
  sized[eocd + 13] = (centralSize >> 8) & 0xff;
  sized[eocd + 14] = 0;
  sized[eocd + 15] = 0;
  assertBytes(readRpManifest(tracked(sized).reader), manifest);

  const zip64 = zip64Manifest(text("zip64"));
  const central = 30 + "manifest.json".length + "zip64".length;
  const extraStart = central + 46 + "manifest.json".length;
  const shortUncompressed = Uint8Array.from(zip64);
  shortUncompressed[central + 30] = 8;
  shortUncompressed[central + 31] = 0;
  shortUncompressed[extraStart + 2] = 4;
  shortUncompressed[extraStart + 3] = 0;
  assert.equal(readRpManifest(tracked(shortUncompressed).reader), null);

  const shortCompressed = Uint8Array.from(zip64);
  shortCompressed[central + 30] = 12;
  shortCompressed[central + 31] = 0;
  shortCompressed[extraStart + 2] = 8;
  shortCompressed[extraStart + 3] = 0;
  assert.equal(readRpManifest(tracked(shortCompressed).reader), null);

  const pastEnd = Uint8Array.from(zip64);
  pastEnd[extraStart + 2] = 8;
  pastEnd[extraStart + 3] = 0;
  assert.equal(readRpManifest(tracked(pastEnd).reader), null);

  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const payload = built.payloads[0];
  if (!payload) throw new Error("payload");
  const shortPayload: ByteReader = {
    size: built.bytes.length,
    read(offset, length) {
      if (offset === payload.start) {
        return built.bytes.subarray(offset, offset + Math.max(0, length - 1));
      }
      return built.bytes.subarray(offset, offset + length);
    },
  };
  assert.equal(readRpManifest(shortPayload), null);
});

void test("a directory offset equal to the reader size returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const smashed = Uint8Array.from(built.bytes);
  const eocd = smashed.length - 22;
  smashed[eocd + 16] = smashed.length & 0xff;
  smashed[eocd + 17] = (smashed.length >> 8) & 0xff;
  smashed[eocd + 18] = (smashed.length >> 16) & 0xff;
  smashed[eocd + 19] = (smashed.length >> 24) & 0xff;
  const payload = built.payloads[0];
  if (!payload) throw new Error("payload");
  const directory = built.bytes.subarray(
    payload.start + payload.length,
    payload.start + payload.length + 46 + "manifest.json".length,
  );
  const reader: ByteReader = {
    size: smashed.length,
    read(offset, length) {
      if (offset >= smashed.length) return directory.subarray(0, length);
      return smashed.subarray(offset, offset + length);
    },
  };
  assert.equal(readRpManifest(reader), null);
});

void test("a directory offset past the archive returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const smashed = Uint8Array.from(built.bytes);
  const eocd = smashed.length - 22;
  smashed[eocd + 16] = 0xff;
  smashed[eocd + 17] = 0xff;
  smashed[eocd + 18] = 0;
  smashed[eocd + 19] = 0;
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});

void test("an unsafe zip64 field returns null even when the classic record has that field", () => {
  const manifest = text("zip64-classic");
  const full = zip64Manifest(manifest);
  const header = full.length - 22 - 20 - 56;
  const unsafeCount = Uint8Array.from(full);
  unsafeCount[unsafeCount.length - 22 + 10] = 1;
  unsafeCount[unsafeCount.length - 22 + 11] = 0;
  unsafeCount.fill(0xff, header + 32, header + 40);
  assert.equal(readRpManifest(tracked(unsafeCount).reader), null);
  const unsafeSize = Uint8Array.from(full);
  const central = manifestLocalLength(manifest);
  unsafeSize[unsafeSize.length - 22 + 12] = central;
  unsafeSize[unsafeSize.length - 22 + 13] = 0;
  unsafeSize[unsafeSize.length - 22 + 14] = 0;
  unsafeSize[unsafeSize.length - 22 + 15] = 0;
  unsafeSize.fill(0xff, header + 40, header + 48);
  assert.equal(readRpManifest(tracked(unsafeSize).reader), null);
  const unsafeOffset = Uint8Array.from(full);
  unsafeOffset[unsafeOffset.length - 22 + 16] = central;
  unsafeOffset[unsafeOffset.length - 22 + 17] = 0;
  unsafeOffset[unsafeOffset.length - 22 + 18] = 0;
  unsafeOffset[unsafeOffset.length - 22 + 19] = 0;
  unsafeOffset.fill(0xff, header + 48, header + 56);
  assert.equal(readRpManifest(tracked(unsafeOffset).reader), null);
});

void test("a zip64 directory with one unsafe field returns null", () => {
  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  const countHuge = Uint8Array.from(full);
  const header = countHuge.length - 22 - 20 - 56;
  countHuge.fill(0xff, header + 32, header + 40);
  assert.equal(readRpManifest(tracked(countHuge).reader), null);
  const sizeHuge = Uint8Array.from(full);
  sizeHuge.fill(0xff, header + 40, header + 48);
  assert.equal(readRpManifest(tracked(sizeHuge).reader), null);
  const offsetHuge = Uint8Array.from(full);
  offsetHuge.fill(0xff, header + 48, header + 56);
  assert.equal(readRpManifest(tracked(offsetHuge).reader), null);
});

void test("a zip64 count of zero hides the manifest even when the sentinel is set", () => {
  const manifest = text("zip64-zero");
  const bytes = Uint8Array.from(zip64Partial(manifest, "count"));
  const header = bytes.length - 22 - 20 - 56;
  bytes[header + 32] = 0;
  bytes[header + 33] = 0;
  bytes[header + 34] = 0;
  bytes[header + 35] = 0;
  bytes[header + 36] = 0;
  bytes[header + 37] = 0;
  bytes[header + 38] = 0;
  bytes[header + 39] = 0;
  assert.equal(readRpManifest(tracked(bytes).reader), null);
});

void test("a central directory cut inside one header returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const cut = Uint8Array.from(built.bytes);
  const eocd = cut.length - 22;
  cut[eocd + 12] = 30;
  cut[eocd + 13] = 0;
  cut[eocd + 14] = 0;
  cut[eocd + 15] = 0;
  assert.equal(readRpManifest(tracked(cut).reader), null);
});

void test("a central directory that stops inside any header field returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  for (const size of [9, 11, 23, 27, 29, 31, 33, 45]) {
    const cut = Uint8Array.from(built.bytes);
    const eocd = cut.length - 22;
    cut[eocd + 12] = size;
    cut[eocd + 13] = 0;
    cut[eocd + 14] = 0;
    cut[eocd + 15] = 0;
    assert.equal(readRpManifest(tracked(cut).reader), null);
  }
});

void test("a central header needs 46 bytes and a full header still reads", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const payload = built.payloads[0];
  if (!payload) throw new Error("payload");
  const directory = payload.start + payload.length;
  const short = Uint8Array.from(built.bytes);
  const eocd = short.length - 22;
  short[eocd + 12] = 45;
  short[eocd + 13] = 0;
  short[eocd + 14] = 0;
  short[eocd + 15] = 0;
  assert.equal(directory + 45 <= short.length, true);
  assert.equal(readRpManifest(tracked(short).reader), null);
  assert.equal(
    Buffer.from(readRpManifest(tracked(built.bytes).reader) ?? []).toString(),
    "manifest",
  );
});

void test("a zip64 header that only marks uncompressed size still reads", () => {
  const manifest = text("zip64-uncomp");
  const partial = Uint8Array.from(zip64Partial(manifest, "size"));
  assertBytes(readRpManifest(tracked(partial).reader), manifest);
});

void test("a zip64 header that marks only the compressed size still reads", () => {
  const manifest = text("zip64-comp");
  const bytes = zip64OneSize(manifest, "compressed");
  assertBytes(readRpManifest(tracked(bytes).reader), manifest);
});

void test("a zip64 header that marks only the uncompressed size with one extra value still reads", () => {
  const manifest = text("zip64-uncomp-one");
  const bytes = zip64OneSize(manifest, "uncompressed");
  assertBytes(readRpManifest(tracked(bytes).reader), manifest);
});

void test("a commented archive still finds the manifest and a short file does not", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const comment = Buffer.alloc(60000, 65);
  const commented = Buffer.concat([built.bytes, comment]);
  commented[built.bytes.length - 2] = comment.length & 255;
  commented[built.bytes.length - 1] = comment.length >> 8;
  assert.equal(
    Buffer.from(readRpManifest(tracked(commented).reader) ?? []).toString(),
    "manifest",
  );
  assert.equal(
    readRpManifest(tracked(built.bytes.subarray(0, 21)).reader),
    null,
  );
  assert.equal(readRpManifest(tracked(new Uint8Array()).reader), null);
  const empty = Buffer.alloc(22);
  empty.writeUInt32LE(0x06054b50, 0);
  assert.equal(readRpManifest(tracked(empty).reader), null);
  const farComment = Buffer.alloc(65500, 66);
  const far = Buffer.concat([built.bytes, farComment]);
  far[built.bytes.length - 2] = farComment.length & 255;
  far[built.bytes.length - 1] = farComment.length >> 8;
  assert.equal(
    Buffer.from(readRpManifest(tracked(far).reader) ?? []).toString(),
    "manifest",
  );
});

void test("local extra, central extra, and a central comment still expose the manifest", () => {
  const manifest = text("extra-manifest");
  const built = archive([
    {
      name: "manifest.json",
      data: manifest,
      method: 0,
      localExtra: Uint8Array.from([1, 2, 3, 4]),
      extra: Uint8Array.from([9, 9, 0, 0]),
      comment: Uint8Array.from([7, 7]),
    },
  ]);
  assertBytes(readRpManifest(tracked(built.bytes).reader), manifest);
});

void test("a zip64 directory count at the safe integer limit still finds the manifest", () => {
  const manifest = text("safe-count");
  const bytes = zip64Manifest(manifest);
  const copy = Buffer.from(bytes);
  const eocd64 = copy.length - 22 - 20 - 56;
  copy.writeBigUInt64LE(BigInt(Number.MAX_SAFE_INTEGER), eocd64 + 32);
  assertBytes(readRpManifest(tracked(copy).reader), manifest);
  copy.writeBigUInt64LE(BigInt(Number.MAX_SAFE_INTEGER) + 1n, eocd64 + 32);
  assert.equal(readRpManifest(tracked(copy).reader), null);
});

void test("the manifest can sit behind another directory entry with extra and comment", () => {
  const manifest = text("second-manifest");
  const built = archive([
    {
      name: "notes.txt",
      data: text("skip"),
      method: 0,
      extra: Uint8Array.from([1, 2, 3, 4]),
      comment: Uint8Array.from([5, 6]),
    },
    {
      name: "manifest.json",
      data: manifest,
      method: 0,
      localExtra: Uint8Array.from([7, 8]),
    },
  ]);
  assertBytes(readRpManifest(tracked(built.bytes).reader), manifest);
});

void test("a central header missing any required field returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const payload = built.payloads[0];
  if (!payload) throw new Error("payload");
  const directory = payload.start + payload.length;
  for (const size of [9, 11, 23, 27, 29, 31, 33, 45]) {
    const cut = new Uint8Array(directory + size + 22);
    cut.set(built.bytes.subarray(0, directory + size));
    cut.set(built.bytes.subarray(built.bytes.length - 22), directory + size);
    cut[directory + size + 12] = size;
    cut[directory + size + 13] = 0;
    cut[directory + size + 14] = 0;
    cut[directory + size + 15] = 0;
    cut[directory + size + 16] = 0;
    cut[directory + size + 17] = 0;
    cut[directory + size + 18] = 0;
    cut[directory + size + 19] = 0;
    assert.equal(readRpManifest(tracked(cut).reader), null);
  }
});

void test("a zip64 extra shorter than one field header returns null", () => {
  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  const smashed = Uint8Array.from(full);
  const central = manifestLocalLength(manifest);
  smashed[central + 30] = 2;
  smashed[central + 31] = 0;
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});

void test("an EOCD at the start of the file still finds a manifest stored in the comment", () => {
  const built = archive([
    { name: "manifest.json", data: text("comment-manifest"), method: 0 },
  ]);
  const payload = built.payloads[0];
  if (!payload) throw new Error("payload");
  const body = Buffer.from(built.bytes.subarray(0, built.bytes.length - 22));
  const directory = payload.start + payload.length;
  body.writeUInt32LE(22, directory + 42);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(1, 8);
  eocd.writeUInt16LE(1, 10);
  eocd.writeUInt32LE(body.length - directory, 12);
  eocd.writeUInt32LE(22 + directory, 16);
  eocd.writeUInt16LE(body.length, 20);
  const wrapped = Buffer.concat([eocd, body]);
  assert.equal(
    Buffer.from(readRpManifest(tracked(wrapped).reader) ?? []).toString(),
    "comment-manifest",
  );
});

void test("reads that start before the file or past the last byte return null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const reader = tracked(built.bytes).reader;
  assert.equal(
    readRpManifest({
      size: reader.size,
      read(offset, length) {
        if (offset < 0) throw new Error("negative");
        return reader.read(offset, length);
      },
    }) !== null,
    true,
  );
  assert.equal(
    readRpManifest({
      size: 0,
      read() {
        return new Uint8Array();
      },
    }),
    null,
  );
});

void test("a reader that cannot read the empty end of the file returns null", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  const reader: ByteReader = {
    size: built.bytes.length,
    read(offset, length) {
      if (offset === built.bytes.length && length === 0) {
        return new Uint8Array([0]);
      }
      return built.bytes.subarray(offset, offset + length);
    },
  };
  assert.equal(readRpManifest(reader), null);
});

void test("an empty stored manifest at the end of its local file still reads", () => {
  const built = archive([
    { name: "manifest.json", data: new Uint8Array(), method: 0 },
  ]);
  assertBytes(readRpManifest(tracked(built.bytes).reader), new Uint8Array());
});

void test("a trailing empty directory entry still finds the manifest", () => {
  const built = archive([
    { name: "manifest.json", data: text("manifest"), method: 0 },
    { name: "", data: text("pad"), method: 0 },
  ]);
  assert.equal(
    Buffer.from(readRpManifest(tracked(built.bytes).reader) ?? []).toString(),
    "manifest",
  );
});

void test("the manifest can sit behind a leading empty directory entry", () => {
  const built = archive([
    { name: "", data: text("pad"), method: 0 },
    { name: "manifest.json", data: text("manifest"), method: 0 },
  ]);
  assert.equal(
    Buffer.from(readRpManifest(tracked(built.bytes).reader) ?? []).toString(),
    "manifest",
  );
});

void test("a zip64 locator read before the file returns null", () => {
  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  const body = Buffer.from(full.subarray(0, full.length - 22));
  const eocd = Buffer.from(full.subarray(full.length - 22));
  const wrapped = Buffer.concat([eocd, body]);
  const reader: ByteReader = {
    size: wrapped.length,
    read(offset, length) {
      if (offset < 0) throw new Error("negative");
      return wrapped.subarray(offset, offset + length);
    },
  };
  assert.equal(readRpManifest(reader), null);
});

void test("a directory count hides a later matching entry", () => {
  const manifest = text('{"format":1}');
  const built = archive([
    { name: "unused.bin", data: text("skip"), method: 0 },
    { name: "manifest.json", data: manifest, method: 0 },
  ]);
  const truncated = Buffer.from(built.bytes);
  truncated.writeUInt16LE(1, truncated.length - 14);
  truncated.writeUInt16LE(1, truncated.length - 12);
  assert.equal(readRpManifest(tracked(truncated).reader), null);
  assertBytes(readRpManifest(tracked(built.bytes).reader), manifest);
});

void test("a zip64 extra header of exactly four bytes returns null", () => {
  const manifest = text("zip64");
  const full = zip64Manifest(manifest);
  const smashed = Uint8Array.from(full);
  const central = manifestLocalLength(manifest);
  smashed[central + 30] = 4;
  smashed[central + 31] = 0;
  assert.equal(readRpManifest(tracked(smashed).reader), null);
});
