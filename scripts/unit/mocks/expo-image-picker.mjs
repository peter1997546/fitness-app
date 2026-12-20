export async function requestMediaLibraryPermissionsAsync() {
  if (globalThis.__imagePermission) return globalThis.__imagePermission();
  return { granted: true };
}

export async function launchImageLibraryAsync() {
  if (globalThis.__imagePicker) return globalThis.__imagePicker();
  return { canceled: true, assets: [] };
}
