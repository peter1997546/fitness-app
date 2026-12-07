export function blockControlKey(
  blocks: readonly { readonly id: string; readonly categoryId: string }[],
  block: { readonly id: string; readonly categoryId: string },
): string {
  let count = 0;
  for (const item of blocks) {
    if (item.categoryId === block.categoryId) count += 1;
  }
  return count > 1 ? block.id : block.categoryId;
}
