import { File, FileMode } from "expo-file-system";
import type { ByteReader } from "./rp-zip";

export type RpBackupFile = {
  readonly reader: ByteReader;
  close(): void;
};

export function openRpBackup(uri: string): RpBackupFile {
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
