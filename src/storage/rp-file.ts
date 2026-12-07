import { File, FileMode } from "expo-file-system";
import type { ByteReader } from "./rp-zip";

export type RpBackupFile = {
  readonly reader: ByteReader;
  close(): void;
};

export async function openRpBackup(uri: string): Promise<RpBackupFile> {
  try {
    return openRpHandle(uri);
  } catch {
    const response = await fetch(uri);
    if (!response.ok) throw new Error("file");
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      reader: {
        size: bytes.byteLength,
        read(offset, length) {
          return bytes.subarray(offset, offset + length);
        },
      },
      close() {},
    };
  }
}

function openRpHandle(uri: string): RpBackupFile {
  const handle = new File(uri).open(FileMode.ReadOnly);
  const size = handle.size;
  if (size === null) {
    handle.close();
    throw new Error("file");
  }
  return {
    reader: {
      size,
      read(offset, length) {
        handle.offset = offset;
        return handle.readBytesSync(length);
      },
    },
    close() {
      handle.close();
    },
  };
}
