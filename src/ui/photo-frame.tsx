import { useEffect, useState } from "react";
import { Image } from "react-native";
import { photoAspectRatio } from "./photo-aspect";

export function PhotoFrame({
  uri,
  onError,
}: {
  uri: string;
  onError?: () => void;
}) {
  const [aspectRatio, setAspectRatio] = useState(1);
  useEffect(() => {
    let current = true;
    Image.getSize(
      uri,
      (width, height) => {
        if (!current) return;
        const ratio = photoAspectRatio({ width, height });
        if (ratio !== null) setAspectRatio(ratio);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [uri]);
  return (
    <Image
      source={{ uri }}
      resizeMode="contain"
      onError={onError}
      style={{ width: "100%", aspectRatio }}
    />
  );
}
