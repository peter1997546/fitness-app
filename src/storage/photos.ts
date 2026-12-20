import { Directory, File, Paths } from "expo-file-system";
import type { PhotoId } from "../domain/program";

function photoFile(photoId: PhotoId): File {
  return new File(Paths.document, "photos", `${photoId}.jpg`);
}

export function photoUri(photoId: PhotoId): string {
  return photoFile(photoId).uri;
}

export async function writePhoto(
  photoId: PhotoId,
  sourceUri: string,
): Promise<void> {
  const folder = new Directory(Paths.document, "photos");
  if (!folder.exists) folder.create();
  await new File(sourceUri).copy(photoFile(photoId), { overwrite: true });
}

export function deletePhoto(photoId: PhotoId): Promise<void> {
  const file = photoFile(photoId);
  if (!file.exists) return Promise.resolve();
  try {
    file.delete();
  } catch (error) {
    return Promise.reject(error instanceof Error ? error : new Error("delete"));
  }
  return Promise.resolve();
}
