import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  chromeExecutable,
  evidencePath,
  expoVersion,
  gitSha,
  parseArgs,
  tail,
  waitForExit,
} from "../.cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const driver = path.join(
  repoRoot,
  ".cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs",
);
const backup = path.join(
  repoRoot,
  ".cursor/skills/verify-fitness-app/scripts/fixtures/rp-fitness-backup.zip",
);

/**
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} [env]
 */
function run(args, env = {}) {
  const next = { ...process.env, ...env };
  if (!("FITNESS_VERIFY_HOME" in env)) delete next["FITNESS_VERIFY_HOME"];
  if (!("FITNESS_VERIFY_PORT" in env)) delete next["FITNESS_VERIFY_PORT"];
  if (!("FITNESS_VERIFY_EVIDENCE" in env))
    delete next["FITNESS_VERIFY_EVIDENCE"];
  return spawnSync(process.execPath, [driver, ...args], {
    cwd: repoRoot,
    encoding: "utf8",
    env: next,
  });
}

/**
 * @param {import("node:child_process").SpawnSyncReturns<string>} result
 */
function assertOk(result) {
  assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
}

/**
 * @param {import("node:child_process").SpawnSyncReturns<string>} result
 * @param {RegExp} match
 */
function assertFail(result, match) {
  assert.notEqual(result.status, 0, `${result.stdout}${result.stderr}`);
  assert.match(`${result.stdout}${result.stderr}`, match);
}

/**
 * @param {string} needle
 * @returns {number[]}
 */
function pidsWithArg(needle) {
  /** @type {number[]} */
  const pids = [];
  for (const entry of fs.readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const cmdline = fs.readFileSync(`/proc/${entry}/cmdline`, "utf8");
      if (cmdline.includes(needle)) pids.push(Number(entry));
    } catch {
      // process exited
    }
  }
  return pids;
}

/**
 * @param {number} pid
 */
function killIfAlive(pid) {
  if (pid <= 0 || pid === process.pid) return;
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // already gone
  }
}

/**
 * @param {string} home
 */
function killHomeProcesses(home) {
  const pidFile = path.join(home, "driver.pid");
  if (fs.existsSync(pidFile)) {
    killIfAlive(Number(fs.readFileSync(pidFile, "utf8")));
  }
  for (const pid of pidsWithArg(path.join(home, "chrome-profile"))) {
    killIfAlive(pid);
  }
}

/**
 * @param {unknown} error
 * @returns {boolean}
 */
function isNotEmpty(error) {
  return (
    error instanceof Error && "code" in error && error.code === "ENOTEMPTY"
  );
}

/**
 * @param {string} home
 */
function removeVerifyHome(home) {
  killHomeProcesses(home);
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      fs.rmSync(home, { recursive: true, force: true });
      return;
    } catch (error) {
      if (!isNotEmpty(error)) throw error;
      spawnSync("sleep", ["0.1"]);
    }
  }
  fs.rmSync(home, { recursive: true, force: true });
}

test("fitness-verify helpers cover parse, chrome, git, expo, tail, and wait", async () => {
  const sparse = [];
  sparse[1] = "launch";
  assert.deepEqual(parseArgs(sparse).positional, ["launch"]);
  assert.equal(parseArgs(["browser", "see", "--exact"]).flags.exact, true);
  assert.equal(chromeExecutable(), chromeExecutable());
  const previousChrome = process.env["FITNESS_VERIFY_CHROME"];
  process.env["FITNESS_VERIFY_CHROME"] = "playwright";
  assert.equal(chromeExecutable(), undefined);
  process.env["FITNESS_VERIFY_CHROME"] = "/usr/local/bin/google-chrome";
  assert.equal(chromeExecutable(), "/usr/local/bin/google-chrome");
  if (previousChrome === undefined) delete process.env["FITNESS_VERIFY_CHROME"];
  else process.env["FITNESS_VERIFY_CHROME"] = previousChrome;
  assert.equal(tail("/tmp/fitness-verify-missing-log"), "");
  const previousHome = process.env["FITNESS_VERIFY_HOME"];
  delete process.env["FITNESS_VERIFY_HOME"];
  const proof = path.join(
    os.tmpdir(),
    `fitness-verify-proof-${process.pid}.txt`,
  );
  assert.equal(evidencePath(proof), path.resolve(proof));
  fs.rmSync(proof, { force: true });
  if (previousHome === undefined) delete process.env["FITNESS_VERIFY_HOME"];
  else process.env["FITNESS_VERIFY_HOME"] = previousHome;
  const previousPath = process.env["PATH"];
  process.env["PATH"] = "/tmp";
  assert.equal(gitSha(), "");
  process.env["PATH"] = previousPath;
  const previousExpo = process.env["FITNESS_VERIFY_EXPO_JSON"];
  process.env["FITNESS_VERIFY_EXPO_JSON"] =
    "/tmp/fitness-verify-missing-expo.json";
  assert.throws(() => expoVersion(), /expo is not installed/);
  if (previousExpo === undefined)
    delete process.env["FITNESS_VERIFY_EXPO_JSON"];
  else process.env["FITNESS_VERIFY_EXPO_JSON"] = previousExpo;
  const child = spawn(
    process.execPath,
    ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"],
    { detached: true, stdio: "ignore" },
  );
  assert.ok(child.pid);
  const exited = new Promise((resolve) => {
    child.once("exit", resolve);
  });
  await waitForExit(child.pid);
  await exited;
  assert.equal(child.exitCode !== null || child.signalCode !== null, true);
  const lone = spawn(
    process.execPath,
    ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"],
    { stdio: "ignore" },
  );
  assert.ok(lone.pid);
  const loneExited = new Promise((resolve) => {
    lone.once("exit", resolve);
  });
  await waitForExit(lone.pid);
  await loneExited;
  await waitForExit(lone.pid);
  const blocked = spawn(
    process.execPath,
    ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"],
    { stdio: "ignore" },
  );
  assert.ok(blocked.pid);
  const blockedWait = spawnSync(
    process.execPath,
    [
      "--import",
      pathToFileURL(
        path.join(repoRoot, "scripts/fixtures/fitness-verify-kill-fail.mjs"),
      ).href,
      "--input-type=module",
      "-e",
      `import { waitForExit } from ${JSON.stringify(pathToFileURL(driver).href)};
       await waitForExit(${String(blocked.pid)});`,
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(
    blockedWait.status,
    0,
    `${blockedWait.stdout}${blockedWait.stderr}`,
  );
  process.kill(blocked.pid, "SIGKILL");
  const hidden = spawnSync(
    process.execPath,
    [
      "--import",
      pathToFileURL(
        path.join(repoRoot, "scripts/fixtures/fitness-verify-no-chrome.mjs"),
      ).href,
      "--input-type=module",
      "-e",
      `import { chromeExecutable } from ${JSON.stringify(pathToFileURL(driver).href)};
       if (chromeExecutable() !== undefined) process.exit(2);`,
    ],
    { cwd: repoRoot, encoding: "utf8" },
  );
  assert.equal(hidden.status, 0, `${hidden.stdout}${hidden.stderr}`);
});

test("fitness-verify CLI rejects missing home, bad scratch, and unknown commands", () => {
  assertFail(run([]), /Usage: fitness-verify/);
  assertFail(
    run(["doctor"], { FITNESS_VERIFY_CLI_THROW: "string" }),
    /cli-string/,
  );
  assertFail(
    run(["doctor"], { FITNESS_VERIFY_CLI_THROW: "nostack" }),
    /cli-nostack/,
  );
  assertFail(run(["launch"]), /Set FITNESS_VERIFY_HOME/);
  assertFail(
    run(["launch"], { FITNESS_VERIFY_HOME: "/var/tmp/fitness-verify-x" }),
    /must stay under \/tmp/,
  );
  assertFail(
    run(["launch"], { FITNESS_VERIFY_HOME: "/tmp/not-fitness" }),
    /basename must start with fitness-verify/,
  );
  assertFail(
    run(["doctor"], {
      FITNESS_VERIFY_HOME: `/tmp/fitness-verify-missing-${process.pid}`,
    }),
    /No session/,
  );
  assertFail(
    run(["launch"], {
      FITNESS_VERIFY_HOME: `/tmp/fitness-verify-port-${process.pid}`,
    }),
    /FITNESS_VERIFY_PORT/,
  );
  assertFail(
    run(["launch"], {
      FITNESS_VERIFY_HOME: `/tmp/fitness-verify-port-${process.pid}`,
      FITNESS_VERIFY_PORT: "80",
    }),
    /FITNESS_VERIFY_PORT/,
  );
});

test("fitness-verify launch, drive, doctor failures, and cleanup", async () => {
  const home = `/tmp/fitness-verify-cov-${process.pid}`;
  const evidence = fs.mkdtempSync(path.join(os.tmpdir(), "fitness-verify-ev-"));
  const port = await freePort();
  const env = {
    FITNESS_VERIFY_HOME: home,
    FITNESS_VERIFY_PORT: String(port),
    FITNESS_VERIFY_EVIDENCE: evidence,
    FITNESS_VERIFY_READY_MS: "180000",
  };
  try {
    const launched = run(["launch"], env);
    assert.equal(launched.status, 0, `${launched.stdout}${launched.stderr}`);
    assert.match(launched.stdout, /ok=true/);
    assertFail(run(["launch"], env), /Refusing to launch/);
    driveHappy(env, evidence, home);
    driveErrors(env, home);
    doctorFailures(env, home);
    driverRestart(env, home);
    const cleaned = run(["cleanup"], env);
    assert.equal(cleaned.status, 0, `${cleaned.stdout}${cleaned.stderr}`);
    assert.match(cleaned.stdout, /removed=/);
    assert.match(cleaned.stdout, /evidenceKept=/);
  } finally {
    run(["cleanup"], env);
    fs.rmSync(evidence, { recursive: true, force: true });
  }
});

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} evidence
 * @param {string} home
 */
function driveHappy(env, evidence, home) {
  assertOk(run(["browser", "open"], env));
  assertOk(run(["browser", "see", "--text", "課表"], env));
  assertOk(run(["browser", "url"], env));
  const empty = run(["storage"], env);
  assertOk(empty);
  assert.match(empty.stdout, /null/);
  assertFail(run(["storage", "--expect", "missing"], env), /did not contain/);
  fillSchedule(env);
  driveLog(env);
  driveGyms(env);
  driveImport(env);
  assertOk(
    run(
      ["browser", "snapshot", "--path", path.join(evidence, "screen.aria.txt")],
      env,
    ),
  );
  assertOk(
    run(
      [
        "browser",
        "snapshot",
        "--path",
        path.join(evidence, "fallback.aria.txt"),
      ],
      { ...env, FITNESS_VERIFY_ARIA: "0" },
    ),
  );
  assertOk(
    run(
      ["browser", "screenshot", "--path", path.join(evidence, "screen.png")],
      env,
    ),
  );
  assertOk(run(["browser", "reload"], env));
  assertFail(
    run(["browser", "screenshot", "--path", path.join(home, "nope.png")], env),
    /scratch home/,
  );
}

/**
 * @param {NodeJS.ProcessEnv} env
 */
function fillSchedule(env) {
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "排課表"], env),
  );
  assertOk(run(["browser", "see", "--text", "每週幾天"], env));
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "3 天"], env),
  );
  assertOk(
    run(
      [
        "browser",
        "selected",
        "--role",
        "button",
        "--name",
        "3 天",
        "--expect",
        "true",
      ],
      env,
    ),
  );
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "下一步"], env),
  );
  assertOk(run(["browser", "click", "--testid", "manual-day-full_a"], env));
  assertOk(
    run(
      [
        "browser",
        "selected",
        "--testid",
        "manual-day-full_a",
        "--expect",
        "true",
      ],
      env,
    ),
  );
  assertOk(run(["browser", "click", "--testid", "manual-add"], env));
  assertOk(run(["browser", "click", "--testid", "manual-region-lats"], env));
  assertOk(
    run(["browser", "click", "--testid", "manual-category-lat_vertical"], env),
  );
  assertOk(run(["browser", "click", "--testid", "screen-back"], env));
  assertOk(run(["browser", "click", "--testid", "screen-back"], env));
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "下一步"], env),
  );
  assertOk(
    run(
      [
        "browser",
        "fill",
        "--placeholder",
        "請輸入課表名稱",
        "--value",
        "驗證課表",
      ],
      env,
    ),
  );
  assertOk(
    run(
      [
        "browser",
        "value",
        "--placeholder",
        "請輸入課表名稱",
        "--expect",
        "驗證課表",
      ],
      env,
    ),
  );
  assertFail(
    run(
      [
        "browser",
        "value",
        "--placeholder",
        "請輸入課表名稱",
        "--expect",
        "別的",
      ],
      env,
    ),
    /Value was/,
  );
  assertOk(
    run(
      [
        "browser",
        "clearance",
        "--role",
        "button",
        "--name",
        "使用這份課表",
        "--min",
        "1",
      ],
      env,
    ),
  );
  assertFail(
    run(
      [
        "browser",
        "clearance",
        "--role",
        "button",
        "--name",
        "使用這份課表",
        "--min",
        "10000",
      ],
      env,
    ),
    /under/,
  );
  assertOk(
    run(
      ["browser", "click", "--role", "button", "--name", "使用這份課表"],
      env,
    ),
  );
}

/**
 * @param {NodeJS.ProcessEnv} env
 */
function driveGyms(env) {
  assertOk(run(["browser", "open"], env));
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "健身房"], env),
  );
  assertOk(run(["browser", "see", "--text", "還沒有健身房"], env));
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "新增"], env),
  );
  assertOk(run(["browser", "see", "--text", "請輸入健身房名稱"], env));
  assertOk(
    run(
      [
        "browser",
        "fill",
        "--placeholder",
        "請輸入健身房名稱",
        "--value",
        "北區",
      ],
      env,
    ),
  );
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "新增"], env),
  );
  assertOk(run(["browser", "see", "--text", "北區"], env));
  assertOk(
    run(
      [
        "browser",
        "click",
        "--role",
        "button",
        "--name",
        "使用這間",
        "--in-button",
        "北區",
      ],
      env,
    ),
  );
  assertFail(
    run(
      [
        "browser",
        "click",
        "--role",
        "button",
        "--name",
        "沒有這個控制",
        "--in-button",
        "北區",
      ],
      env,
    ),
    /inside 北區/,
  );
  assertOk(
    run(
      [
        "browser",
        "selected",
        "--role",
        "button",
        "--name",
        "使用這間",
        "--in-button",
        "北區",
        "--expect",
        "true",
      ],
      env,
    ),
  );
  assertFail(
    run(
      [
        "browser",
        "selected",
        "--role",
        "button",
        "--name",
        "使用這間",
        "--in-button",
        "北區",
        "--expect",
        "false",
      ],
      env,
    ),
    /aria-selected was true/,
  );
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "北區"], env),
  );
  assertOk(run(["browser", "see", "--text", "改名"], env));
  assertOk(run(["browser", "click", "--role", "button", "--name", "胸"], env));
  assertOk(run(["browser", "see", "--text", "水平推"], env));
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "水平推"], env),
  );
  assertOk(run(["browser", "see", "--text", "槓鈴臥推"], env));
  assertOk(
    run(
      [
        "browser",
        "click",
        "--role",
        "button",
        "--name",
        "在這間",
        "--within-text",
        "槓鈴臥推",
      ],
      env,
    ),
  );
  assertOk(run(["browser", "see", "--text", "已在這間"], env));
  assertOk(run(["browser", "click", "--testid", "screen-back"], env));
  assertOk(run(["browser", "click", "--testid", "screen-back"], env));
  assertOk(run(["browser", "click", "--testid", "screen-back"], env));
  assertOk(run(["browser", "see", "--text", "健身房"], env));
  assertOk(
    run(["browser", "click", "--role", "button", "--name", "不限健身房"], env),
  );
  assertOk(
    run(
      [
        "browser",
        "selected",
        "--role",
        "button",
        "--name",
        "使用這間",
        "--in-button",
        "北區",
      ],
      env,
    ),
  );
  assertFail(
    run(
      [
        "browser",
        "selected",
        "--role",
        "button",
        "--name",
        "使用這間",
        "--in-button",
        "北區",
        "--expect",
        "true",
      ],
      env,
    ),
    /aria-selected was/,
  );
}

/**
 * @param {NodeJS.ProcessEnv} env
 */
function driveLog(env) {
  assertOk(run(["browser", "open"], env));
  assertOk(run(["browser", "click", "--testid", "day-link-full_a"], env));
  assertOk(run(["browser", "see", "--text", "背闊"], env));
  assertOk(run(["browser", "click", "--testid", "category-lat_vertical"], env));
  assertOk(run(["browser", "see", "--text", "高位下拉"], env));
  assertOk(run(["browser", "click", "--testid", "movement-lat_pulldown"], env));
  assertOk(run(["browser", "see", "--text", "備註"], env));
  assertOk(
    run(
      ["browser", "fill", "--testid", "movement-note", "--value", "窄握"],
      env,
    ),
  );
  assertOk(
    run(["browser", "fill", "--testid", "set-weight-0", "--value", "40"], env),
  );
  assertOk(
    run(["browser", "fill", "--testid", "set-reps-0", "--value", "8"], env),
  );
  assertOk(
    run(
      ["browser", "value", "--testid", "set-weight-0", "--expect", "40"],
      env,
    ),
  );
  assertOk(run(["browser", "click", "--testid", "save-log"], env));
  assertOk(run(["browser", "see", "--text", "已儲存"], env));
  const stored = run(["storage"], env);
  assertOk(stored);
  assert.match(stored.stdout, /40/);
}

/**
 * @param {NodeJS.ProcessEnv} env
 */
function driveImport(env) {
  assertOk(run(["browser", "open"], env));
  assertOk(
    run(
      ["browser", "click", "--role", "button", "--name", "讀入 RP 備份"],
      env,
    ),
  );
  assertOk(run(["browser", "see", "--text", "選擇備份"], env));
  assertOk(
    run(["browser", "pick", "--name", "選擇備份", "--file", backup], env),
  );
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} home
 */
function driveErrors(env, home) {
  run(["browser", "open"], env);
  assertFail(run(["browser", "click"], env), /requires --name or --testid/);
  assertFail(
    run(["browser", "click", "--testid", "missing-id"], env),
    /Expected one visible testid/,
  );
  assertFail(
    run(["browser", "click", "--name", "沒有這個按鈕"], env),
    /Expected one visible/,
  );
  assertFail(run(["browser", "fill", "--value", "x"], env), /fill and value/);
  assertFail(
    run(["browser", "fill", "--testid", "app-ready"], env),
    /fill requires --value/,
  );
  assertFail(run(["browser", "see"], env), /requires --text/);
  assertFail(
    run(["browser", "see", "--text", "這段文字不存在"], env),
    /Text not visible/,
  );
  assertFail(
    run(["browser", "absent", "--text", "課表"], env),
    /Text still visible/,
  );
  assertFail(run(["browser", "snapshot"], env), /snapshot requires --path/);
  assertFail(run(["browser", "screenshot"], env), /screenshot requires --path/);
  assertFail(run(["browser", "clearance"], env), /clearance requires --min/);
  assertFail(run(["browser", "pick"], env), /pick requires --name/);
  assertFail(
    run(["browser", "pick", "--name", "選擇備份"], env),
    /pick requires --file/,
  );
  assertFail(
    run(
      ["browser", "pick", "--name", "選擇備份", "--file", "/tmp/missing.zip"],
      env,
    ),
    /No file/,
  );
  assertFail(run(["browser", "nope"], env), /Unknown browser action/);
  assertFail(
    run(["storage", "--expect", "this-is-not-on-disk"], env),
    /did not contain|Snapshot did not contain/,
  );
  assertFail(
    run(
      ["browser", "click", "--name", "排課表", "--within-text", "沒有這段"],
      env,
    ),
    /within-text/,
  );
  assertFail(
    run(
      ["browser", "click", "--name", "新增", "--in-button", "沒有這個錨"],
      env,
    ),
    /Expected one visible button named/,
  );
  assertFail(
    run(
      ["browser", "fill", "--placeholder", "沒有這個欄", "--value", "x"],
      env,
    ),
    /Expected one visible field/,
  );
  assertFail(
    run(["browser", "value", "--testid", "missing-field"], env),
    /Expected one visible testid/,
  );
  assertOk(run(["browser", "open"], env));
  assertOk(run(["browser", "click", "--contains", "--name", "調整"], env));
  void home;
  void backup;
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} home
 */
function doctorFailures(env, home) {
  const sessionFile = path.join(home, "session.json");
  const session = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
  const dead = {
    ...session,
    pid: 999999,
    git: "deadbeef",
    expoVersion: "0.0.0",
  };
  fs.writeFileSync(sessionFile, `${JSON.stringify(dead, null, 2)}\n`);
  const doctor = run(["doctor"], env);
  assert.notEqual(doctor.status, 0);
  assert.match(doctor.stdout, /ok=false/);
  fs.writeFileSync(sessionFile, `${JSON.stringify(session, null, 2)}\n`);
  const restored = run(["doctor"], env);
  assert.equal(restored.status, 0, `${restored.stdout}${restored.stderr}`);
  const proc = run(["doctor"], {
    ...env,
    NODE_OPTIONS: `--import ${pathToFileURL(path.join(repoRoot, "scripts/fixtures/fitness-verify-no-proc.mjs")).href}`,
  });
  assert.notEqual(proc.status, 0);
  const nogit = run(["doctor"], { ...env, PATH: "/tmp" });
  assert.notEqual(nogit.status, 0);
  const noexpo = run(["doctor"], {
    ...env,
    FITNESS_VERIFY_EXPO_JSON: "/tmp/fitness-verify-missing-expo.json",
  });
  assert.notEqual(noexpo.status, 0);
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} home
 */
function driverRestart(env, home) {
  const pid = Number(fs.readFileSync(path.join(home, "driver.pid"), "utf8"));
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    process.kill(pid, "SIGTERM");
  }
  spawnSync("sleep", ["1"]);
  assertOk(run(["browser", "open"], env));
  const dead = JSON.parse(
    fs.readFileSync(path.join(home, "session.json"), "utf8"),
  );
  fs.writeFileSync(
    path.join(home, "session.json"),
    `${JSON.stringify({ ...dead, pid: 999999 }, null, 2)}\n`,
  );
  assertFail(run(["browser", "url"], env), /not running/);
  fs.writeFileSync(
    path.join(home, "session.json"),
    `${JSON.stringify(dead, null, 2)}\n`,
  );
}

test("fitness-verify driver, doctor, and cleanup cover remaining failure paths", async () => {
  const home = `/tmp/fitness-verify-edge-${process.pid}`;
  const evidence = fs.mkdtempSync(
    path.join(os.tmpdir(), "fitness-verify-edge-"),
  );
  const port = await freePort();
  const env = {
    FITNESS_VERIFY_HOME: home,
    FITNESS_VERIFY_PORT: String(port),
    FITNESS_VERIFY_EVIDENCE: evidence,
    FITNESS_VERIFY_READY_MS: "180000",
  };
  try {
    assert.equal(run(["launch"], env).status, 0);
    assertOk(run(["browser", "url"], env));
    const driverForDrop = Number(
      fs.readFileSync(path.join(home, "driver.pid"), "utf8"),
    );
    try {
      process.kill(driverForDrop, "SIGTERM");
    } catch {
      // already gone
    }
    spawnSync("sleep", ["1"]);
    assertOk(
      run(["browser", "url"], { ...env, FITNESS_VERIFY_DROP_PAGE: "1" }),
    );
    const dropped = JSON.parse(
      fs.readFileSync(path.join(home, "session.json"), "utf8"),
    );
    fs.writeFileSync(
      path.join(home, "session.json"),
      `${JSON.stringify({ ...dropped, lastUrl: "" }, null, 2)}\n`,
    );
    assertOk(
      run(["browser", "url"], { ...env, FITNESS_VERIFY_DROP_PAGE: "1" }),
    );
    const driverForEmpty = Number(
      fs.readFileSync(path.join(home, "driver.pid"), "utf8"),
    );
    try {
      process.kill(driverForEmpty, "SIGTERM");
    } catch {
      // already gone
    }
    spawnSync("sleep", ["1"]);
    assertOk(
      run(["browser", "open"], { ...env, FITNESS_VERIFY_EMPTY_PAGES: "1" }),
    );
    assertOk(
      run(["browser", "url"], { ...env, FITNESS_VERIFY_EMPTY_PAGES: "1" }),
    );
    const sock = path.join(home, "driver.sock");
    await sendRpc(sock, JSON.stringify({ action: "ping" }));
    await sendRpc(sock, "");
    await sendRpc(sock, "{");
    await sendRpc(sock, JSON.stringify({ action: "url" }));
    await sendRpc(sock, JSON.stringify({ action: "storage" }));
    const sessionFile = path.join(home, "session.json");
    const session = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
    fs.writeFileSync(sessionFile, "{not-json\n");
    assertFail(run(["doctor"], env), /JSON|Unexpected|Expected/);
    fs.writeFileSync(sessionFile, `${JSON.stringify(session, null, 2)}\n`);
    fs.writeFileSync(
      sessionFile,
      `${JSON.stringify({ ...session, git: "", url: "http://127.0.0.1:1" }, null, 2)}\n`,
    );
    const down = run(["doctor"], env);
    assert.notEqual(down.status, 0);
    assert.match(down.stdout, /git=missing|http=down/);
    fs.writeFileSync(sessionFile, `${JSON.stringify(session, null, 2)}\n`);
    const deadHttp = await spawnHttpStatus(404);
    try {
      fs.writeFileSync(
        sessionFile,
        `${JSON.stringify({ ...session, url: deadHttp.url }, null, 2)}\n`,
      );
      const badHttp = run(["doctor"], env);
      assert.notEqual(badHttp.status, 0);
      assert.match(badHttp.stdout, /http=404/);
    } finally {
      deadHttp.close();
    }
    fs.writeFileSync(sessionFile, `${JSON.stringify(session, null, 2)}\n`);
    const cycle = run(["doctor"], {
      ...env,
      PATH: `${path.join(repoRoot, "scripts/fixtures/fitness-verify-bin")}${path.delimiter}${process.env["PATH"] || ""}`,
      FITNESS_VERIFY_PS_PID: String(session.pid),
    });
    assert.equal(typeof cycle.status, "number");
    fs.writeFileSync(
      sessionFile,
      `${JSON.stringify({ ...session, lastUrl: "" }, null, 2)}\n`,
    );
    const driverPidBefore = Number(
      fs.readFileSync(path.join(home, "driver.pid"), "utf8"),
    );
    try {
      process.kill(driverPidBefore, "SIGTERM");
    } catch {
      // already gone
    }
    spawnSync("sleep", ["1"]);
    assertOk(run(["browser", "open"], env));
    assertOk(run(["browser", "url"], env));
    const driverPid = Number(
      fs.readFileSync(path.join(home, "driver.pid"), "utf8"),
    );
    try {
      process.kill(driverPid, "SIGTERM");
    } catch {
      process.kill(driverPid, "SIGKILL");
    }
    spawnSync("sleep", ["1"]);
    assertOk(
      run(["browser", "snapshot", "--path", path.join(evidence, "aria.txt")], {
        ...env,
        FITNESS_VERIFY_ARIA: "0",
      }),
    );
    const liveDriver = Number(
      fs.readFileSync(path.join(home, "driver.pid"), "utf8"),
    );
    try {
      process.kill(liveDriver, "SIGTERM");
    } catch {
      // already gone
    }
    spawnSync("sleep", ["1"]);
    const doctorReady = run(["doctor"], {
      ...env,
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(repoRoot, "scripts/fixtures/fitness-verify-no-playwright.mjs")).href}`,
    });
    assert.notEqual(doctorReady.status, 0);
    assertFail(
      run(["browser", "url"], {
        ...env,
        NODE_OPTIONS: `--import ${pathToFileURL(path.join(repoRoot, "scripts/fixtures/fitness-verify-no-playwright.mjs")).href}`,
      }),
      /Playwright is not installed|browser driver/,
    );
    const dummy = spawn(
      process.execPath,
      ["-e", "setInterval(() => {}, 1000)"],
      {
        stdio: "ignore",
      },
    );
    assert.ok(dummy.pid);
    fs.writeFileSync(path.join(home, "driver.pid"), String(dummy.pid));
    fs.rmSync(path.join(home, "driver.sock"), { force: true });
    assertOk(run(["browser", "open"], env));
    assertOk(run(["browser", "url"], env));
    const cleaned = run(["cleanup"], {
      ...env,
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(repoRoot, "scripts/fixtures/fitness-verify-no-proc.mjs")).href}`,
    });
    assert.equal(cleaned.status, 0, `${cleaned.stdout}${cleaned.stderr}`);
    assert.equal(run(["launch"], env).status, 0);
    await coverageEdges(home, env, evidence);
    await rpcEdge(home, env);
  } finally {
    run(["cleanup"], env);
    fs.rmSync(evidence, { recursive: true, force: true });
  }
});

test("fitness-verify launch reports expo exit, chrome fallback, and hung driver", async () => {
  const expoHome = `/tmp/fitness-verify-expo-exit-${process.pid}`;
  assertFail(
    run(["launch"], {
      FITNESS_VERIFY_HOME: expoHome,
      FITNESS_VERIFY_PORT: String(await freePort()),
      FITNESS_VERIFY_READY_MS: "5000",
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(repoRoot, "scripts/fixtures/fitness-verify-expo-exit.mjs")).href}`,
    }),
    /Expo exited before it was ready/,
  );
  run(["cleanup"], { FITNESS_VERIFY_HOME: expoHome });
  const chromeHome = `/tmp/fitness-verify-chrome-${process.pid}`;
  const chromeEnv = {
    FITNESS_VERIFY_HOME: chromeHome,
    FITNESS_VERIFY_PORT: String(await freePort()),
    FITNESS_VERIFY_READY_MS: "180000",
  };
  try {
    const launched = run(["launch"], chromeEnv);
    assert.equal(launched.status, 0, `${launched.stdout}${launched.stderr}`);
    const driverPid = Number(
      fs.readFileSync(path.join(chromeHome, "driver.pid"), "utf8"),
    );
    try {
      process.kill(driverPid, "SIGTERM");
    } catch {
      // already gone
    }
    spawnSync("sleep", ["1"]);
    assertFail(
      run(["browser", "url"], {
        ...chromeEnv,
        FITNESS_VERIFY_CHROME: "/bin/false",
      }),
      /Trying Playwright Chromium|browser driver|Executable/,
    );
    assertFail(
      run(["browser", "url"], {
        ...chromeEnv,
        FITNESS_VERIFY_CHROME: "playwright",
      }),
      /browser driver|Executable|Playwright/,
    );
  } finally {
    run(["cleanup"], chromeEnv);
  }
  const hungHome = `/tmp/fitness-verify-hung-${process.pid}`;
  fs.mkdirSync(hungHome, { recursive: true });
  const sock = path.join(hungHome, "driver.sock");
  const dummy = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
  });
  assert.ok(dummy.pid);
  const hung = await spawnHungSocket(sock);
  fs.writeFileSync(path.join(hungHome, "driver.pid"), String(dummy.pid));
  fs.writeFileSync(
    path.join(hungHome, "session.json"),
    `${JSON.stringify({
      pid: process.pid,
      port: 4173,
      url: "http://127.0.0.1:4173",
      home: hungHome,
      profile: path.join(hungHome, "chrome-profile"),
      log: path.join(hungHome, "expo.log"),
      expoVersion: "0",
      git: "x",
      lastUrl: "http://127.0.0.1:4173",
    })}\n`,
  );
  try {
    assertFail(
      run(["browser", "url"], {
        FITNESS_VERIFY_HOME: hungHome,
        FITNESS_VERIFY_READY_MS: "300",
      }),
      /timed out/,
    );
  } finally {
    hung.close();
    try {
      process.kill(dummy.pid, "SIGKILL");
    } catch {
      // already gone
    }
    removeVerifyHome(hungHome);
  }
  const badRpcHome = `/tmp/fitness-verify-badrpc-${process.pid}`;
  fs.mkdirSync(badRpcHome, { recursive: true });
  const badSock = path.join(badRpcHome, "driver.sock");
  const badDummy = spawn(
    process.execPath,
    ["-e", "setInterval(() => {}, 1000)"],
    { stdio: "ignore" },
  );
  assert.ok(badDummy.pid);
  const badRpc = spawn(
    process.execPath,
    [
      "-e",
      `const net=require("net");const fs=require("fs");const sock=process.argv[1];fs.rmSync(sock,{force:true});net.createServer({allowHalfOpen:true},(socket)=>{let data="";socket.on("data",(chunk)=>{data+=chunk;});socket.on("end",()=>socket.end(data.includes("ping")?JSON.stringify({ok:true}):"{"));}).listen(sock,()=>console.log("ready"));`,
      badSock,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await readSpawnLine(badRpc);
  fs.writeFileSync(path.join(badRpcHome, "driver.pid"), String(badDummy.pid));
  fs.writeFileSync(
    path.join(badRpcHome, "session.json"),
    `${JSON.stringify({
      pid: process.pid,
      port: 4173,
      url: "http://127.0.0.1:4173",
      home: badRpcHome,
      profile: path.join(badRpcHome, "chrome-profile"),
      log: path.join(badRpcHome, "expo.log"),
      expoVersion: "0",
      git: "x",
      lastUrl: "http://127.0.0.1:4173",
    })}\n`,
  );
  try {
    assertFail(
      run(["browser", "url"], { FITNESS_VERIFY_HOME: badRpcHome }),
      /JSON|Unexpected|Expected/,
    );
  } finally {
    try {
      process.kill(badDummy.pid, "SIGKILL");
    } catch {
      // already gone
    }
    if (badRpc.pid) process.kill(badRpc.pid, "SIGKILL");
    removeVerifyHome(badRpcHome);
  }
  const deadDriverHome = `/tmp/fitness-verify-dead-driver-${process.pid}`;
  fs.mkdirSync(deadDriverHome, { recursive: true });
  fs.writeFileSync(path.join(deadDriverHome, "driver.pid"), "999999");
  fs.writeFileSync(
    path.join(deadDriverHome, "session.json"),
    `${JSON.stringify({
      pid: process.pid,
      port: 4173,
      url: "http://127.0.0.1:4173",
      home: deadDriverHome,
      profile: path.join(deadDriverHome, "chrome-profile"),
      log: path.join(deadDriverHome, "expo.log"),
      expoVersion: "0",
      git: "x",
      lastUrl: "",
    })}\n`,
  );
  assertFail(
    run(["browser", "url"], {
      FITNESS_VERIFY_HOME: deadDriverHome,
      FITNESS_VERIFY_READY_MS: "400",
    }),
    /browser driver|Playwright|did not open|exited/,
  );
  removeVerifyHome(deadDriverHome);
  const settledHome = `/tmp/fitness-verify-settled-${process.pid}`;
  fs.mkdirSync(settledHome, { recursive: true });
  const settledSock = path.join(settledHome, "driver.sock");
  const settledDummy = spawn(
    process.execPath,
    ["-e", "setInterval(() => {}, 1000)"],
    { stdio: "ignore" },
  );
  assert.ok(settledDummy.pid);
  const settledRpc = spawn(
    process.execPath,
    [
      "-e",
      `const net=require("net");const fs=require("fs");const sock=process.argv[1];fs.rmSync(sock,{force:true});net.createServer({allowHalfOpen:true},(socket)=>{let data="";socket.on("data",(chunk)=>{data+=chunk;});socket.on("end",()=>{socket.end(data.includes("ping")?JSON.stringify({ok:true}):JSON.stringify({ok:true,output:"settled"}));socket.destroy();});}).listen(sock,()=>console.log("ready"));`,
      settledSock,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await readSpawnLine(settledRpc);
  fs.writeFileSync(
    path.join(settledHome, "driver.pid"),
    String(settledDummy.pid),
  );
  fs.writeFileSync(
    path.join(settledHome, "session.json"),
    `${JSON.stringify({
      pid: process.pid,
      port: 4173,
      url: "http://127.0.0.1:4173",
      home: settledHome,
      profile: path.join(settledHome, "chrome-profile"),
      log: path.join(settledHome, "expo.log"),
      expoVersion: "0",
      git: "x",
      lastUrl: "http://127.0.0.1:4173",
    })}\n`,
  );
  try {
    assertOk(run(["browser", "url"], { FITNESS_VERIFY_HOME: settledHome }));
  } finally {
    try {
      process.kill(settledDummy.pid, "SIGKILL");
    } catch {
      // already gone
    }
    if (settledRpc.pid) process.kill(settledRpc.pid, "SIGKILL");
    removeVerifyHome(settledHome);
  }
});

test("fitness-verify launch failures, missing playwright, and cleanup without evidence", async () => {
  const port = Number(await freePort());
  const busy = net.createServer();
  await new Promise((resolve) => {
    busy.listen(port, "127.0.0.1", () => {
      resolve(undefined);
    });
  });
  try {
    assertFail(
      run(["launch"], {
        FITNESS_VERIFY_HOME: `/tmp/fitness-verify-busy-${process.pid}`,
        FITNESS_VERIFY_PORT: String(port),
      }),
      /already in use/,
    );
  } finally {
    busy.close();
  }
  const timeoutHome = `/tmp/fitness-verify-timeout-${process.pid}`;
  assertFail(
    run(["launch"], {
      FITNESS_VERIFY_HOME: timeoutHome,
      FITNESS_VERIFY_PORT: String(await freePort()),
      FITNESS_VERIFY_READY_MS: "1",
    }),
    /Timed out waiting for Expo|browser driver/,
  );
  run(["cleanup"], { FITNESS_VERIFY_HOME: timeoutHome });
  const playHome = `/tmp/fitness-verify-play-${process.pid}`;
  fs.mkdirSync(playHome, { recursive: true });
  fs.writeFileSync(
    path.join(playHome, "session.json"),
    `${JSON.stringify({
      pid: process.pid,
      port: 4173,
      url: "http://127.0.0.1:4173",
      home: playHome,
      profile: path.join(playHome, "chrome-profile"),
      log: path.join(playHome, "expo.log"),
      expoVersion: "0",
      git: "x",
      lastUrl: "http://127.0.0.1:4173",
    })}\n`,
  );
  assertFail(
    run(["driver"], {
      FITNESS_VERIFY_HOME: playHome,
      NODE_OPTIONS: `--import ${pathToFileURL(path.join(repoRoot, "scripts/fixtures/fitness-verify-no-playwright.mjs")).href}`,
    }),
    /Playwright is not installed/,
  );
  removeVerifyHome(playHome);
  const cleanHome = `/tmp/fitness-verify-clean-${process.pid}`;
  fs.mkdirSync(cleanHome, { recursive: true });
  const cleaned = run(["cleanup"], { FITNESS_VERIFY_HOME: cleanHome });
  assert.equal(cleaned.status, 0, `${cleaned.stdout}${cleaned.stderr}`);
  assert.doesNotMatch(cleaned.stdout, /evidenceKept=/);
});

/**
 * @param {number} status
 * @returns {Promise<{ url: string, close: () => void }>}
 */
async function spawnHttpStatus(status) {
  const child = spawn(
    process.execPath,
    [
      "-e",
      `const http=require("http");const s=http.createServer((q,r)=>{r.writeHead(${String(status)});r.end();});s.listen(0,"127.0.0.1",()=>console.log(s.address().port));`,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const port = await readSpawnLine(child);
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => {
      if (child.pid) process.kill(child.pid, "SIGKILL");
    },
  };
}

/**
 * @param {string} sock
 * @returns {Promise<{ close: () => void }>}
 */
async function spawnHungSocket(sock) {
  const child = spawn(
    process.execPath,
    [
      "-e",
      `const net=require("net");const fs=require("fs");const sock=process.argv[1];fs.rmSync(sock,{force:true});net.createServer({allowHalfOpen:true},(socket)=>{let data="";socket.on("data",(chunk)=>{data+=chunk;});socket.on("end",()=>{if(data.includes("ping"))socket.end(JSON.stringify({ok:true}));else setTimeout(()=>socket.end(JSON.stringify({ok:true})),500);});}).listen(sock,()=>console.log("ready"));`,
      sock,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await readSpawnLine(child);
  return {
    close: () => {
      if (child.pid) process.kill(child.pid, "SIGKILL");
    },
  };
}

/**
 * @param {import("node:child_process").ChildProcess} child
 * @returns {Promise<string>}
 */
function readSpawnLine(child) {
  const stdout = child.stdout;
  if (!stdout) return Promise.reject(new Error("spawn stdout"));
  return new Promise((resolve, reject) => {
    let text = "";
    const timer = setTimeout(() => reject(new Error("spawn line")), 5000);
    stdout.on("data", (chunk) => {
      text += chunk;
      if (!text.includes("\n")) return;
      clearTimeout(timer);
      resolve(text.trim());
    });
    child.on("error", reject);
  });
}

/**
 * @param {string} home
 */
async function stopDriver(home) {
  const driverPid = Number(
    fs.readFileSync(path.join(home, "driver.pid"), "utf8"),
  );
  try {
    process.kill(driverPid, "SIGTERM");
  } catch {
    // already gone
  }
  const start = Date.now();
  while (Date.now() - start < 5000) {
    try {
      process.kill(driverPid, 0);
    } catch {
      return;
    }
    spawnSync("sleep", ["0.1"]);
  }
}

/**
 * @param {string} home
 * @param {NodeJS.ProcessEnv} env
 */
async function restartDriver(home, env) {
  await stopDriver(home);
  assertOk(run(["browser", "open"], env));
}

/**
 * @param {string} sock
 * @param {string} reply
 * @returns {Promise<import("node:child_process").ChildProcess>}
 */
async function spawnReplySocket(sock, reply) {
  const child = spawn(
    process.execPath,
    [
      "-e",
      `const net=require("net");const fs=require("fs");const sock=process.argv[1];const reply=process.argv[2];fs.rmSync(sock,{force:true});net.createServer({allowHalfOpen:true},(socket)=>{let data="";socket.on("data",(chunk)=>{data+=chunk;});socket.on("end",()=>socket.end(data.includes("ping")?JSON.stringify({ok:true}):reply));}).listen(sock,()=>console.log("ready"));`,
      sock,
      reply,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  await readSpawnLine(child);
  return child;
}

/**
 * @param {string} home
 * @param {NodeJS.ProcessEnv} env
 * @param {string} evidence
 */
async function coverageEdges(home, env, evidence) {
  const sessionFile = path.join(home, "session.json");
  const session = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
  await stopDriver(home);
  fs.writeFileSync(
    sessionFile,
    `${JSON.stringify({ ...session, lastUrl: "" }, null, 2)}\n`,
  );
  assertOk(run(["browser", "url"], env));
  fs.writeFileSync(
    sessionFile,
    `${JSON.stringify({ ...session, lastUrl: "" }, null, 2)}\n`,
  );
  const dropEnv = { ...env, FITNESS_VERIFY_DROP_PAGE: "1" };
  await restartDriver(home, dropEnv);
  assertOk(run(["browser", "url"], dropEnv));
  fs.writeFileSync(
    sessionFile,
    `${JSON.stringify({ ...session, lastUrl: "" }, null, 2)}\n`,
  );
  assertOk(run(["browser", "url"], dropEnv));
  const blankEnv = { ...env, FITNESS_VERIFY_INJECT: "blank" };
  await restartDriver(home, blankEnv);
  assertFail(
    run(["browser", "click", "--name", "沒有這個按鈕"], blankEnv),
    /Expected one visible/,
  );
  const withinEnv = { ...env, FITNESS_VERIFY_INJECT: "within" };
  await restartDriver(home, withinEnv);
  assertFail(
    run(
      ["browser", "click", "--name", "fv-go", "--within-text", "fv-eq"],
      withinEnv,
    ),
    /within-text/,
  );
  assertFail(
    run(
      ["browser", "click", "--name", "fv-go", "--within-text", "fv-miss"],
      withinEnv,
    ),
    /within-text/,
  );
  assertFail(
    run(
      ["browser", "click", "--name", "fv-go", "--within-text", "fv-hid"],
      withinEnv,
    ),
    /within-text/,
  );
  const throwEnv = {
    ...env,
    FITNESS_VERIFY_INJECT: "within",
    FITNESS_VERIFY_VISIBLE_THROW: "1",
  };
  await restartDriver(home, throwEnv);
  assertFail(
    run(
      ["browser", "click", "--name", "fv-go", "--within-text", "fv-eq"],
      throwEnv,
    ),
    /within-text|closed|Target/,
  );
  const boxEnv = {
    ...env,
    FITNESS_VERIFY_INJECT: "within",
    FITNESS_VERIFY_NO_BOX: "1",
  };
  await restartDriver(home, boxEnv);
  assertFail(
    run(
      ["browser", "click", "--name", "fv-go", "--within-text", "fv-eq"],
      boxEnv,
    ),
    /within-text|fv-go|visible/,
  );
  const detachEnv = { ...env, FITNESS_VERIFY_CLEARANCE_DETACH: "1" };
  await restartDriver(home, detachEnv);
  assertFail(
    run(
      [
        "browser",
        "clearance",
        "--role",
        "button",
        "--name",
        "排課表",
        "--min",
        "1",
      ],
      detachEnv,
    ),
    /could not measure/,
  );
  const driverThrowEnv = { ...env, FITNESS_VERIFY_DRIVER_THROW: "string" };
  await stopDriver(home);
  assertFail(run(["browser", "url"], driverThrowEnv), /driver-string/);
  const viewportEnv = { ...env, FITNESS_VERIFY_NO_VIEWPORT: "1" };
  await restartDriver(home, viewportEnv);
  assertFail(
    run(
      [
        "browser",
        "clearance",
        "--role",
        "button",
        "--name",
        "排課表",
        "--min",
        "1",
      ],
      viewportEnv,
    ),
    /no viewport/,
  );
  await stopDriver(home);
  assertOk(run(["browser", "open"], env));
  const doctorThrow = run(["doctor"], {
    ...env,
    FITNESS_VERIFY_DOCTOR_THROW: "string",
  });
  assert.notEqual(doctorThrow.status, 0);
  assert.match(`${doctorThrow.stdout}${doctorThrow.stderr}`, /doctor-string/);
  await stopDriver(home);
  const dummy = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], {
    stdio: "ignore",
  });
  assert.ok(dummy.pid);
  const readyFail = await spawnReplySocket(
    path.join(home, "driver.sock"),
    JSON.stringify({ ok: false }),
  );
  fs.writeFileSync(path.join(home, "driver.pid"), String(dummy.pid));
  try {
    const doctorReady = run(["doctor"], env);
    assert.notEqual(doctorReady.status, 0);
    assert.match(
      `${doctorReady.stdout}${doctorReady.stderr}`,
      /app-ready failed|ok=false/,
    );
    assertFail(run(["browser", "url"], env), /browser driver failed/);
  } finally {
    if (readyFail.pid) process.kill(readyFail.pid, "SIGKILL");
    try {
      process.kill(dummy.pid, "SIGKILL");
    } catch {
      // already gone
    }
  }
  fs.writeFileSync(sessionFile, `${JSON.stringify(session, null, 2)}\n`);
  assertOk(run(["browser", "open"], env));
  const killHome = `/tmp/fitness-verify-kill-${process.pid}`;
  fs.mkdirSync(killHome, { recursive: true });
  const stuck = spawn(
    process.execPath,
    ["-e", "process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);"],
    { stdio: "ignore" },
  );
  assert.ok(stuck.pid);
  fs.writeFileSync(
    path.join(killHome, "session.json"),
    `${JSON.stringify({ ...session, pid: stuck.pid, home: killHome }, null, 2)}\n`,
  );
  const blockedCleanup = run(["cleanup"], {
    FITNESS_VERIFY_HOME: killHome,
    NODE_OPTIONS: `--import ${pathToFileURL(path.join(repoRoot, "scripts/fixtures/fitness-verify-kill-fail.mjs")).href}`,
  });
  assert.equal(
    blockedCleanup.status,
    0,
    `${blockedCleanup.stdout}${blockedCleanup.stderr}`,
  );
  process.kill(stuck.pid, "SIGKILL");
  void evidence;
}

/**
 * @param {string} home
 * @param {NodeJS.ProcessEnv} env
 */
async function rpcEdge(home, env) {
  const sessionFile = path.join(home, "session.json");
  const session = JSON.parse(fs.readFileSync(sessionFile, "utf8"));
  const driverPid = Number(
    fs.readFileSync(path.join(home, "driver.pid"), "utf8"),
  );
  try {
    process.kill(driverPid, "SIGTERM");
  } catch {
    // already gone
  }
  spawnSync("sleep", ["1"]);
  const dropEnv = {
    ...env,
    FITNESS_VERIFY_PAINT_MS: "400",
    FITNESS_VERIFY_DROP_PAGE: "1",
  };
  assertOk(run(["browser", "url"], dropEnv));
  fs.writeFileSync(
    sessionFile,
    `${JSON.stringify({ ...session, lastUrl: "about:blank" }, null, 2)}\n`,
  );
  assertFail(run(["browser", "url"], dropEnv), /paint|driver|ready|Timed out/);
  fs.writeFileSync(sessionFile, "{bad\n");
  const badCleanup = run(["cleanup"], { ...env, FITNESS_VERIFY_HOME: home });
  assert.equal(
    badCleanup.status,
    0,
    `${badCleanup.stdout}${badCleanup.stderr}`,
  );
}

/**
 * @param {string} sock
 * @param {string} payload
 */
function sendRpc(sock, payload) {
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      `const net=require("net");const sock=process.argv[1];const payload=process.argv[2];const socket=net.connect(sock);socket.on("error",(error)=>{console.error(error);process.exit(1);});socket.on("data",()=>{});socket.on("end",()=>process.exit(0));socket.on("close",()=>process.exit(3));socket.end(payload);setTimeout(()=>process.exit(2),30000);`,
      sock,
      payload,
    ],
    { encoding: "utf8" },
  );
  if (result.status !== 0) {
    const logPath = path.join(path.dirname(sock), "driver.log");
    const log = fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8") : "";
    const pidPath = path.join(path.dirname(sock), "driver.pid");
    const pid = fs.existsSync(pidPath)
      ? fs.readFileSync(pidPath, "utf8").trim()
      : "";
    const alive = pid ? spawnSync("kill", ["-0", pid]).status : "none";
    throw new Error(
      `rpc ${String(result.status)} pid=${pid} alive=${String(alive)} sock=${String(fs.existsSync(sock))} ${result.stderr}\n${log}`,
    );
  }
  return Promise.resolve();
}

/**
 * @returns {Promise<number>}
 */
function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("port"));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
    server.on("error", reject);
  });
}
