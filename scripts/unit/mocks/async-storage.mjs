const store = new Map();
let epoch = 0;

const AsyncStorage = {
  async getItem(key) {
    if (globalThis.__asyncStorageFail === "get") throw new Error("get");
    return store.has(key) ? store.get(key) : null;
  },
  async setItem(key, value) {
    const started = epoch;
    if (globalThis.__asyncStorageFail === "set") throw new Error("set");
    await Promise.resolve();
    if (started !== epoch) return;
    store.set(key, String(value));
  },
  async removeItem(key) {
    store.delete(key);
  },
  async clear() {
    store.clear();
  },
};

export default AsyncStorage;

export function resetAsyncStorage() {
  epoch += 1;
  store.clear();
  globalThis.__asyncStorageFail = null;
}

export function asyncStorageDump() {
  return Object.fromEntries(store);
}
