export function photoAspectRatio(size: {
  width: number;
  height: number;
}): number | null {
  if (
    !Number.isFinite(size.width) ||
    !Number.isFinite(size.height) ||
    size.width <= 0 ||
    size.height <= 0
  ) {
    return null;
  }
  return size.width / size.height;
}
