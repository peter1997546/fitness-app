// Controllable AsyncStorage. setItem stays pending until the checker settles it,
// which is the await point inside TrainingProvider's write chain.

const BAG = "__verifyTrainingSaveStorage";

function bag() {
  const holder = globalThis;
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

export function diskText() {
  return bag().disk;
}

export function setDisk(value) {
  bag().disk = value;
}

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

export async function setItem(_key, value) {
  const state = bag();
  if (state.inflight) {
    state.overlap = true;
    throw new Error("overlap");
  }
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  state.inflight = { value, resolve, reject };
  return promise;
}

export default { getItem, setItem };
