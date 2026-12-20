import { useState } from "react";
import type { PhotoId } from "../domain/program";
import { photoUri } from "../storage/photos";
import { PhotoFrame } from "./photo-frame";
import { Stack } from "./stack";
import { Text } from "./text";

export function MovementPhoto({ photoId }: { photoId: PhotoId }) {
  const [missing, setMissing] = useState(false);
  if (missing) return <Text role="body">找不到這張照片</Text>;
  return (
    <PhotoFrame
      uri={photoUri(photoId)}
      onError={() => {
        setMissing(true);
      }}
    />
  );
}

export function MovementPhotos({ photoIds }: { photoIds: readonly PhotoId[] }) {
  if (photoIds.length === 0) return null;
  return (
    <Stack gap="sm">
      {photoIds.map((photoId) => (
        <MovementPhoto key={photoId} photoId={photoId} />
      ))}
    </Stack>
  );
}
