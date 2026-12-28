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

/** @type {string | null} */
let diskReadOverride = null;
let diskReadOverrideArmed = false;

/**
 * @param {string | null} value
 * @param {boolean} [armed]
 */
export function overrideDiskRead(value, armed = true) {
  diskReadOverride = value;
  diskReadOverrideArmed = armed;
}

/** @returns {string | null} */
export function diskText() {
  if (diskReadOverrideArmed) return diskReadOverride;
  return bag().disk;
}

/** @type {string | null} */
let diskRewrite = null;
let diskRewriteArmed = false;

/**
 * @param {string | null} value
 * @param {boolean} [armed]
 */
export function rewriteDisk(value, armed = value !== null) {
  diskRewrite = value;
  diskRewriteArmed = armed;
}

/** @param {string | null} value */
export function setDisk(value) {
  bag().disk = diskRewriteArmed ? diskRewrite : value;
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
  if (diskRewriteArmed) bag().disk = diskRewrite;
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
  /** @type {{ resolve?: (value?: void) => void, reject?: (error: Error) => void }} */
  const pending = {};
  const promise = new Promise((res, rej) => {
    pending.resolve = res;
    pending.reject = rej;
  });
  state.inflight = {
    value,
    resolve: /** @type {(value?: void) => void} */ (pending.resolve),
    reject: /** @type {(error: Error) => void} */ (pending.reject),
  };
  return promise;
}

export default {
  getItem,
  setItem,
};
