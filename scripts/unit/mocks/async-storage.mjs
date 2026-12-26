/** @type {Map<string, string>} */
const store = new Map();
let epoch = 0;
/** @type {Promise<void> | null} */
let hold = null;
/** @type {(() => void) | null} */
let releaseHold = null;

const AsyncStorage = {
  /** @param {string} key */
  async getItem(key) {
    if (hold) await hold;
    if (globalThis.__asyncStorageFail === "get") throw new Error("get");
    return store.has(key) ? store.get(key) : null;
  },
  /**
   * @param {string} key
   * @param {unknown} value
   */
  async setItem(key, value) {
    const started = epoch;
    if (globalThis.__asyncStorageFail === "set") throw new Error("set");
    await Promise.resolve();
    if (started !== epoch) return;
    store.set(key, String(value));
  },
  /** @param {string} key */
  async removeItem(key) {
    store.delete(key);
  },
  async clear() {
    store.clear();
  },
};

export default AsyncStorage;

export function holdAsyncStorage() {
  hold = new Promise((resolve) => {
    releaseHold = resolve;
  });
}

export function releaseAsyncStorage() {
  const release = releaseHold;
  hold = null;
  releaseHold = null;
  if (release) release();
}

export function resetAsyncStorage() {
  epoch += 1;
  store.clear();
  globalThis.__asyncStorageFail = null;
  releaseAsyncStorage();
}

export function asyncStorageDump() {
  return Object.fromEntries(store);
}
