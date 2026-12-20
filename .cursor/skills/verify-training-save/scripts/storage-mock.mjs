// Controllable AsyncStorage. setItem stays pending until the checker settles it,
// which is the await point inside TrainingProvider's write chain.

const BAG = "__verifyTrainingSaveStorage";

/**
 * @typedef {{
 *   value: string,
 *   resolve: (value?: void) => void,
 *   reject: (error: Error) => void,
 * }} InflightWrite
 */

/**
 * @typedef {{
 *   disk: string | null,
 *   inflight: InflightWrite | null,
 *   overlap: boolean,
 * }} StorageBag
 */

/** @returns {StorageBag} */
function bag() {
  const holder =
    /** @type {typeof globalThis & Record<string, StorageBag | undefined>} */ (
      globalThis
    );
  if (!holder[BAG]) {
    holder[BAG] = { disk: null, inflight: null, overlap: false };
  }
  return holder[BAG];
}

export function resetStorage() {
  const state = bag();
  state.disk = null;
  state.inflight = null;
  state.overlap = false;
}

/** @returns {string | null} */
export function diskText() {
  return bag().disk;
}

/** @param {string | null} value */
export function setDisk(value) {
  bag().disk = value;
}

/** @returns {InflightWrite | null} */
export function inflightWrite() {
  return bag().inflight;
}

export function abandonInflight() {
  bag().inflight = null;
}

export function takeOverlap() {
  const state = bag();
  const overlap = state.overlap;
  state.overlap = false;
  return overlap;
}

export async function getItem() {
  return bag().disk;
}

/**
 * @param {string} _key
 * @param {string} value
 */
export async function setItem(_key, value) {
  const state = bag();
  if (state.inflight) {
    state.overlap = true;
    throw new Error("overlap");
  }
  /** @type {(value?: void) => void} */
  let resolve = () => undefined;
  /** @type {(error: Error) => void} */
  let reject = () => undefined;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  state.inflight = { value, resolve, reject };
  return promise;
}

export default { getItem, setItem };
