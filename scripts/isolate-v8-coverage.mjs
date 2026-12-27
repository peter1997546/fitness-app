import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Keep nested tsx coverage out of the parent c8 directory.
 * @template T
 * @param {() => T | Promise<T>} fn
 * @returns {Promise<T>}
 */
export async function withIsolatedV8(fn) {
  const previous = process.env["NODE_V8_COVERAGE"];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nested-v8-"));
  process.env["NODE_V8_COVERAGE"] = dir;
  try {
    return await fn();
  } finally {
    if (previous === undefined) delete process.env["NODE_V8_COVERAGE"];
    else process.env["NODE_V8_COVERAGE"] = previous;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
