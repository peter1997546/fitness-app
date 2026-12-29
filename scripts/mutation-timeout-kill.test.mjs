import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, test } from "node:test";
import { measureMutation, repoRoot } from "./measure-mutation.mjs";

const MARKER = "mutation-timeout-kill.marker";

/**
 * @param {string} cwd
 */
function workerRoot(cwd) {
  return cwd.endsWith(" (deleted)") ? cwd.slice(0, -" (deleted)".length) : cwd;
}

/**
 * @param {string} cwd
 */
function markedWorker(cwd) {
  try {
    return fs.existsSync(path.join(workerRoot(cwd), MARKER));
  } catch {
    return false;
  }
}

/**
 * @returns {Array<{ pid: number, cwd: string, cmd: string }>}
 */
function mutationProcesses() {
  /** @type {Array<{ pid: number, cwd: string, cmd: string }>} */
  const rows = [];
  for (const name of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    const pid = Number(name);
    try {
      const cwd = fs.readlinkSync(`/proc/${pid}/cwd`);
      const cmd = fs
        .readFileSync(`/proc/${pid}/cmdline`, "utf8")
        .replace(/\0/g, " ");
      if (cwd.includes("mutation-worker-") && markedWorker(cwd)) {
        rows.push({ pid, cwd, cmd: cmd.trim() });
      }
    } catch {
      continue;
    }
  }
  return rows;
}

/**
 * @param {number} pid
 */
function processState(pid) {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    const close = stat.lastIndexOf(")");
    return stat.slice(close + 2).split(" ")[0] ?? "";
  } catch {
    return "";
  }
}

/**
 * @param {Iterable<number>} pids
 */
function living(pids) {
  return [...pids].filter((pid) => {
    const state = processState(pid);
    return state !== "" && state !== "Z";
  });
}

/**
 * @param {string} dir
 */
function writeHangFixture(dir) {
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });
  fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
  fs.writeFileSync(
    path.join(dir, "scripts", "unit", "register.mjs"),
    "export {};\n",
  );
  fs.symlinkSync(
    path.join(repoRoot, "node_modules"),
    path.join(dir, "node_modules"),
  );
  fs.writeFileSync(
    path.join(dir, "src", "flag.ts"),
    "export function down(n: number) {\n  let current = n;\n  while (current > 0) current = current - 1;\n  return current;\n}\n",
  );
  fs.writeFileSync(
    path.join(dir, "src", "flag.test.ts"),
    'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { down } from "./flag.ts";\ntest("down", () => { assert.equal(down(1), 0); });\n',
  );
  fs.writeFileSync(path.join(dir, MARKER), "timeout-kill\n");
}

/**
 * @param {Set<number>} seen
 */
function watchMutationPids(seen) {
  return setInterval(() => {
    for (const row of mutationProcesses()) seen.add(row.pid);
  }, 100);
}

/**
 * @param {Iterable<number>} pids
 */
function killPids(pids) {
  for (const pid of pids) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      continue;
    }
  }
}

describe("mutation timeout kill", { concurrency: 1 }, () => {
  test("mutation timeout kills the hanging test process and leaves no deleted worker cwd", async () => {
    const dir = fs.mkdtempSync(
      path.join(os.tmpdir(), "mutation-timeout-kill-"),
    );
    /** @type {Set<number>} */
    const seen = new Set();
    const watcher = watchMutationPids(seen);
    try {
      writeHangFixture(dir);
      const started = Date.now();
      const report = await measureMutation({ root: dir });
      const elapsed = Date.now() - started;
      clearInterval(watcher);
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.equal(report.killed >= 1, true);
      assert.equal(elapsed >= 30000, true);
      assert.equal(seen.size >= 1, true);
      assert.deepEqual(living(seen), []);
      assert.deepEqual(
        mutationProcesses().filter((row) => seen.has(row.pid)),
        [],
      );
    } finally {
      clearInterval(watcher);
      killPids(living(seen));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test("mutation timeout kills hang descendants when group kill throws", async () => {
    const dir = fs.mkdtempSync(
      path.join(os.tmpdir(), "mutation-timeout-group-"),
    );
    /** @type {Set<number>} */
    const seen = new Set();
    const watcher = watchMutationPids(seen);
    try {
      writeHangFixture(dir);
      const child = path.join(dir, "run.mjs");
      fs.writeFileSync(
        child,
        `import fs from "node:fs";
const origKill = process.kill.bind(process);
process.kill = (pid, signal) => {
  if (typeof pid === "number" && pid < 0) throw new Error("no group");
  return origKill(pid, signal);
};
const origRead = fs.readFileSync.bind(fs);
let skippedStat = false;
fs.readFileSync = (file, options) => {
  if (
    !skippedStat &&
    file === "/proc/1/stat"
  ) {
    skippedStat = true;
    throw new Error("gone");
  }
  return origRead(file, options);
};
const { measureMutation } = await import(${JSON.stringify(path.join(repoRoot, "scripts/measure-mutation.mjs"))});
const report = await measureMutation({ root: ${JSON.stringify(dir)} });
if (!(report.killed >= 1)) process.exit(2);
`,
      );
      const started = Date.now();
      const result = await new Promise(
        /**
         * @param {(value: { status: number | null, stdout: string, stderr: string }) => void} resolve
         * @param {(reason: unknown) => void} reject
         */
        (resolve, reject) => {
          const proc = spawn(process.execPath, [child], {
            stdio: ["ignore", "pipe", "pipe"],
          });
          let stdout = "";
          let stderr = "";
          proc.stdout?.on("data", (chunk) => {
            stdout += String(chunk);
          });
          proc.stderr?.on("data", (chunk) => {
            stderr += String(chunk);
          });
          const timer = setTimeout(() => {
            if (proc.pid) process.kill(proc.pid, "SIGKILL");
          }, 45000);
          proc.on("error", reject);
          proc.on("exit", (status) => {
            clearTimeout(timer);
            resolve({ status, stdout, stderr });
          });
        },
      );
      const elapsed = Date.now() - started;
      clearInterval(watcher);
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
      assert.equal(elapsed >= 30000, true);
      assert.equal(seen.size >= 1, true);
      assert.deepEqual(living(seen), []);
      assert.deepEqual(
        mutationProcesses().filter((row) => seen.has(row.pid)),
        [],
      );
    } finally {
      clearInterval(watcher);
      killPids(living(seen));
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
