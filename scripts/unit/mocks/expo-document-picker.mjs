export async function getDocumentAsync() {
  if (globalThis.__documentPicker) return globalThis.__documentPicker();
  return { canceled: true, assets: [] };
}
