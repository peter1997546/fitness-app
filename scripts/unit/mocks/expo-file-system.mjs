const files = new Map();
const folders = new Set();

function joinUri(parts) {
  return parts
    .map((part) => {
      if (part && typeof part === "object" && "uri" in part)
        return String(part.uri).replace(/\/$/, "");
      return String(part).replace(/\/$/, "");
    })
    .join("/");
}

export const Paths = {
  document: { uri: "file://document" },
  cache: { uri: "file://cache" },
};

export const FileMode = { ReadOnly: "r" };

export class Directory {
  constructor(...parts) {
    this.uri = joinUri(parts);
  }
  get exists() {
    return folders.has(this.uri);
  }
  create() {
    folders.add(this.uri);
  }
}

export class File {
  constructor(...parts) {
    this.uri = joinUri(parts);
  }
  get exists() {
    return files.has(this.uri);
  }
  create() {
    if (!files.has(this.uri)) files.set(this.uri, new Uint8Array());
  }
  delete() {
    files.delete(this.uri);
  }
  async write(bytes) {
    files.set(
      this.uri,
      bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes),
    );
  }
  async copy(dest, options) {
    const source = files.get(this.uri);
    if (!source) throw new Error("missing");
    if (!options?.overwrite && files.has(dest.uri)) throw new Error("exists");
    files.set(dest.uri, source);
  }
  open() {
    const bytes = files.get(this.uri);
    if (!bytes) throw new Error("file");
    let offset = 0;
    return {
      get size() {
        if (globalThis.__fileSizeNull) return null;
        return bytes.byteLength;
      },
      get offset() {
        return offset;
      },
      set offset(value) {
        offset = value;
      },
      readBytesSync(length) {
        const slice = bytes.subarray(offset, offset + length);
        offset += slice.byteLength;
        return slice;
      },
      close() {},
    };
  }
}

export function resetFileSystem() {
  files.clear();
  folders.clear();
}

export function putFile(uri, bytes) {
  files.set(
    uri,
    bytes instanceof Uint8Array
      ? bytes
      : new TextEncoder().encode(String(bytes)),
  );
}

export function readFile(uri) {
  return files.get(uri) ?? null;
}

export function throwNonError() {
  throw "disk";
}
