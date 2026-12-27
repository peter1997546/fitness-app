#!/usr/bin/env node
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const verifyScript =
  process.env["FITNESS_VERIFY_SCRIPT"] ||
  path.join(
    repoRoot,
    ".cursor/skills/verify-fitness-app/scripts/fitness-verify.mjs",
  );
const featuresDir =
  process.env["FITNESS_VERIFY_FEATURES"] ||
  path.join(repoRoot, ".cursor/skills/verify-fitness-app/features");
const evidenceRoot =
  process.env["FITNESS_VERIFY_EVIDENCE"] || "/tmp/fitness-verify-map-evidence";
const fixture = path.join(
  repoRoot,
  ".cursor/skills/verify-fitness-app/scripts/fixtures/rp-fitness-backup.zip",
);

const FEATURES = /** @type {const} */ ([
  "manual-schedule",
  "log-set",
  "movement-library",
  "gyms",
  "saved-plans",
  "six-day-sheet",
  "rp-import",
]);
const outcomePath =
  process.env["FITNESS_VERIFY_MAP_OUTCOME"] ||
  "/tmp/fitness-verify-map-outcome.json";

/** @param {string} message */
function fail(message) {
  throw new Error(message);
}

function featureFiles() {
  return fs
    .readdirSync(featuresDir)
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => name.replace(/\.md$/, ""))
    .sort();
}

function assertFeatureFiles() {
  const found = featureFiles();
  const expected = [...FEATURES].sort();
  if (found.join(",") !== expected.join(",")) {
    fail(
      `feature map is ${found.join(", ")}, script runs ${expected.join(", ")}`,
    );
  }
}

/**
 * @param {string[]} args
 * @param {NodeJS.ProcessEnv} env
 */
function runVerify(args, env) {
  const result = spawnSync(process.execPath, [verifyScript, ...args], {
    cwd: repoRoot,
    env,
    encoding: "utf8",
    stdio: "inherit",
  });
  if (result.status !== 0) {
    fail(`verify ${args.join(" ")} exited ${result.status}`);
  }
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string[]} flags
 */
function click(env, flags) {
  runVerify(["browser", "click", ...flags], env);
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} text
 */
function see(env, text) {
  runVerify(["browser", "see", "--text", text], env);
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} text
 */
function absent(env, text) {
  runVerify(["browser", "absent", "--text", text], env);
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string[]} flags
 */
function fill(env, flags) {
  runVerify(["browser", "fill", ...flags], env);
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} feature
 * @param {string} name
 */
function proof(env, feature, name) {
  const dir = path.join(evidenceRoot, feature);
  fs.mkdirSync(dir, { recursive: true });
  runVerify(
    [
      "browser",
      "snapshot",
      "--aria",
      "--path",
      path.join(dir, `${name}.aria.txt`),
    ],
    env,
  );
  runVerify(
    ["browser", "screenshot", "--path", path.join(dir, `${name}.png`)],
    env,
  );
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string[]} days
 */
function adoptPullPlan(env, days) {
  click(env, ["--role", "button", "--name", "排課表"]);
  see(env, "每週幾天");
  click(env, ["--role", "button", "--name", "3 天"]);
  see(env, "下一步");
  click(env, ["--role", "button", "--name", "下一步"]);
  see(env, "自己排");
  for (const day of days) {
    click(env, ["--testid", `manual-day-${day}`]);
    click(env, ["--testid", "manual-add"]);
    see(env, "胸");
    click(env, ["--testid", "manual-region-lats"]);
    see(env, "垂直拉");
    click(env, ["--testid", "manual-category-lat_vertical"]);
    click(env, ["--testid", "screen-back"]);
    click(env, ["--testid", "screen-back"]);
    see(env, "背闊 · 垂直拉");
  }
  click(env, ["--role", "button", "--name", "下一步"]);
  see(env, "這一份");
  click(env, ["--role", "button", "--name", "使用這份課表"]);
  see(env, "調整課表");
}

/**
 * @param {NodeJS.ProcessEnv} env
 * @param {string} name
 */
function saveNamedPlan(env, name) {
  click(env, ["--role", "button", "--name", "排課表"]);
  see(env, "每週幾天");
  click(env, ["--role", "button", "--name", "3 天"]);
  see(env, "下一步");
  click(env, ["--role", "button", "--name", "下一步"]);
  see(env, "自己排");
  click(env, ["--testid", "manual-add"]);
  click(env, ["--testid", "manual-region-chest"]);
  click(env, ["--testid", "manual-category-chest_horizontal"]);
  click(env, ["--testid", "screen-back"]);
  click(env, ["--testid", "screen-back"]);
  see(env, "胸 · 水平推");
  click(env, ["--role", "button", "--name", "下一步"]);
  see(env, "這一份");
  click(env, ["--role", "button", "--name", "儲存課表"]);
  fill(env, ["--placeholder", "請輸入課表名稱", "--value", name]);
  click(env, ["--role", "button", "--name", "儲存課表"]);
  see(env, "調整課表");
}

/** @param {NodeJS.ProcessEnv} env */
function driveManualSchedule(env) {
  click(env, ["--role", "button", "--name", "排課表"]);
  see(env, "每週幾天");
  absent(env, "下一步");
  click(env, ["--role", "button", "--name", "3 天"]);
  see(env, "下一步");
  runVerify(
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
  );
  click(env, ["--role", "button", "--name", "下一步"]);
  see(env, "自己排");
  click(env, ["--testid", "manual-add"]);
  click(env, ["--testid", "manual-region-chest"]);
  click(env, ["--testid", "manual-category-chest_horizontal"]);
  click(env, ["--testid", "screen-back"]);
  click(env, ["--testid", "screen-back"]);
  see(env, "胸 · 水平推");
  click(env, ["--role", "button", "--name", "下一步"]);
  see(env, "這一份");
  click(env, ["--role", "button", "--name", "使用這份課表"]);
  see(env, "調整課表");
  proof(env, "manual-schedule", "home");
  click(env, ["--testid", "day-link-full_a"]);
  see(env, "胸 · 水平推");
  runVerify(["storage", "--expect", "chest_horizontal"], env);
  runVerify(["browser", "reload"], env);
  see(env, "胸 · 水平推");
  runVerify(["browser", "open"], env);
  click(env, ["--role", "button", "--name", "調整課表"]);
  see(env, "胸 · 水平推");
  click(env, ["--testid", "manual-remove-chest_horizontal"]);
  absent(env, "胸 · 水平推");
}

/** @param {NodeJS.ProcessEnv} env */
function driveLogSet(env) {
  adoptPullPlan(env, ["full_a"]);
  click(env, ["--testid", "day-link-full_a"]);
  see(env, "背闊 · 垂直拉");
  click(env, ["--testid", "category-lat_vertical"]);
  see(env, "高位下拉");
  click(env, ["--testid", "movement-lat_pulldown"]);
  see(env, "換動作");
  fill(env, ["--testid", "movement-note", "--value", "窄握"]);
  runVerify(["storage", "--expect", "窄握"], env);
  fill(env, ["--testid", "set-weight-0", "--value", "40"]);
  fill(env, ["--testid", "set-reps-0", "--value", "8"]);
  runVerify(
    ["browser", "value", "--testid", "set-weight-0", "--expect", "40"],
    env,
  );
  click(env, ["--testid", "save-log"]);
  see(env, "已儲存");
  proof(env, "log-set", "saved");
  runVerify(["storage", "--expect", '"weight":"40"'], env);
  runVerify(["browser", "reload"], env);
  click(env, ["--testid", "movement-lat_pulldown"]);
  runVerify(
    ["browser", "value", "--testid", "set-weight-0", "--expect", "40"],
    env,
  );
  click(env, ["--testid", "screen-back"]);
  see(env, "調整課表");
  click(env, ["--testid", "day-link-full_a"]);
  see(env, "選動作");
  click(env, ["--testid", "category-lat_vertical"]);
  click(env, ["--testid", "movement-lat_pulldown"]);
  click(env, ["--role", "button", "--name", "換動作"]);
  see(env, "選動作");
}

/** @param {NodeJS.ProcessEnv} env */
function driveLogPeak(env) {
  adoptPullPlan(env, ["full_a", "full_b"]);
  click(env, ["--testid", "day-link-full_a"]);
  see(env, "背闊 · 垂直拉");
  click(env, ["--testid", "category-lat_vertical"]);
  see(env, "高位下拉");
  click(env, ["--testid", "movement-lat_pulldown"]);
  see(env, "第1組");
  fill(env, ["--testid", "set-weight-0", "--value", "40"]);
  fill(env, ["--testid", "set-reps-0", "--value", "8"]);
  click(env, ["--testid", "save-log"]);
  see(env, "已儲存");
  runVerify(["browser", "open"], env);
  click(env, ["--testid", "day-link-full_b"]);
  see(env, "背闊 · 垂直拉");
  click(env, ["--testid", "category-lat_vertical"]);
  see(env, "高位下拉");
  click(env, ["--testid", "movement-lat_pulldown"]);
  see(env, "最佳 40 kg × 8");
  click(env, ["--testid", "reset-peak"]);
  see(env, "沒有最佳");
  runVerify(
    ["browser", "value", "--testid", "set-weight-0", "--expect", ""],
    env,
  );
  absent(env, "重設最佳");
  runVerify(["storage", "--expect", '"weight":"40"'], env);
  runVerify(["browser", "reload"], env);
  see(env, "高位下拉");
  click(env, ["--testid", "movement-lat_pulldown"]);
  see(env, "沒有最佳");
  runVerify(["browser", "open"], env);
  click(env, ["--testid", "day-link-full_a"]);
  see(env, "背闊 · 垂直拉");
  click(env, ["--testid", "category-lat_vertical"]);
  see(env, "高位下拉");
  click(env, ["--testid", "movement-lat_pulldown"]);
  runVerify(
    ["browser", "value", "--testid", "set-weight-0", "--expect", "40"],
    env,
  );
  runVerify(["browser", "open"], env);
  click(env, ["--role", "button", "--name", "動作庫"]);
  see(env, "動作庫");
  click(env, ["--role", "button", "--name", "背闊"]);
  see(env, "垂直拉");
  click(env, ["--role", "button", "--name", "垂直拉"]);
  see(env, "尚無紀錄");
}

/** @param {NodeJS.ProcessEnv} env */
function driveMovementLibrary(env) {
  click(env, ["--role", "button", "--name", "動作庫"]);
  see(env, "動作庫");
  see(env, "胸");
  click(env, ["--role", "button", "--name", "胸"]);
  see(env, "水平推");
  click(env, ["--role", "button", "--name", "水平推"]);
  see(env, "槓鈴臥推");
  absent(env, "請輸入動作名稱");
  click(env, ["--role", "button", "--name", "加入動作"]);
  see(env, "加入動作");
  click(env, ["--role", "button", "--name", "加入"]);
  see(env, "請輸入動作名稱");
  fill(env, ["--placeholder", "請輸入動作名稱", "--value", "暫停臥推"]);
  click(env, ["--role", "button", "--name", "加入"]);
  see(env, "暫停臥推");
  runVerify(["storage", "--expect", "暫停臥推"], env);
  proof(env, "movement-library", "added");
  click(env, [
    "--role",
    "button",
    "--name",
    "移除",
    "--within-text",
    "暫停臥推",
  ]);
  absent(env, "暫停臥推");
  click(env, [
    "--role",
    "button",
    "--name",
    "編輯",
    "--within-text",
    "槓鈴臥推",
  ]);
  see(env, "備註");
  fill(env, ["--testid", "movement-note", "--value", "驗證備註"]);
  runVerify(["storage", "--expect", "驗證備註"], env);
}

/** @param {NodeJS.ProcessEnv} env */
function driveGyms(env) {
  click(env, ["--role", "button", "--name", "健身房"]);
  see(env, "健身房");
  see(env, "還沒有健身房");
  click(env, ["--role", "button", "--name", "新增"]);
  see(env, "請輸入健身房名稱");
  fill(env, ["--placeholder", "請輸入健身房名稱", "--value", "北區"]);
  click(env, ["--role", "button", "--name", "新增"]);
  see(env, "北區");
  runVerify(["storage", "--expect", "北區"], env);
  click(env, ["--role", "button", "--name", "使用這間", "--in-button", "北區"]);
  runVerify(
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
  );
  proof(env, "gyms", "current");
  click(env, ["--role", "button", "--name", "北區"]);
  see(env, "改名");
  click(env, ["--role", "button", "--name", "改名"]);
  fill(env, ["--placeholder", "請輸入健身房名稱", "--value", "東區"]);
  click(env, ["--role", "button", "--name", "完成"]);
  see(env, "東區");
  runVerify(["storage", "--expect", "東區"], env);
  click(env, ["--role", "button", "--name", "胸"]);
  see(env, "水平推");
  click(env, ["--role", "button", "--name", "水平推"]);
  see(env, "槓鈴臥推");
  click(env, [
    "--role",
    "button",
    "--name",
    "在這間",
    "--within-text",
    "槓鈴臥推",
  ]);
  see(env, "已在這間");
  click(env, ["--testid", "screen-back"]);
  click(env, ["--testid", "screen-back"]);
  click(env, ["--testid", "screen-back"]);
  see(env, "健身房");
  click(env, ["--role", "button", "--name", "不限健身房"]);
  click(env, ["--role", "button", "--name", "東區"]);
  click(env, ["--role", "button", "--name", "刪除"]);
  see(env, "刪除這間健身房後，動作和紀錄都還在。");
  click(env, ["--role", "button", "--name", "刪除"]);
  absent(env, "東區");
}

/** @param {NodeJS.ProcessEnv} env */
function driveSavedPlans(env) {
  click(env, ["--role", "button", "--name", "已存課表"]);
  see(env, "已存課表");
  see(env, "還沒有已存課表");
  runVerify(["browser", "open"], env);
  saveNamedPlan(env, "驗證課表");
  runVerify(["browser", "open"], env);
  click(env, ["--role", "button", "--name", "已存課表"]);
  see(env, "已存課表");
  see(env, "驗證課表");
  see(env, "使用中");
  proof(env, "saved-plans", "list");
  click(env, ["--role", "button", "--name", "驗證課表", "--contains"]);
  absent(env, "載入");
  click(env, ["--role", "button", "--name", "改名"]);
  fill(env, ["--placeholder", "請輸入課表名稱", "--value", "比賽週"]);
  click(env, ["--role", "button", "--name", "完成"]);
  see(env, "比賽週");
  runVerify(["storage", "--expect", "比賽週"], env);
  click(env, ["--role", "button", "--name", "刪除"]);
  see(env, "刪除這個名稱後，紀錄還在。");
  click(env, ["--role", "button", "--name", "刪除"]);
  absent(env, "比賽週");
}

/** @param {NodeJS.ProcessEnv} env */
function driveSixDay(env) {
  click(env, ["--testid", "load-six-day"]);
  see(env, "自己排");
  see(env, "推 A");
  see(env, "胸 · 水平推");
  click(env, ["--testid", "screen-back"]);
  see(env, "排課表");
  absent(env, "調整課表");
  click(env, ["--role", "button", "--name", "排課表"]);
  see(env, "胸 · 水平推");
  runVerify(["storage", "--expect", "chest_horizontal"], env);
  runVerify(["browser", "reload"], env);
  see(env, "胸 · 水平推");
  click(env, ["--role", "button", "--name", "下一步"]);
  click(env, ["--role", "button", "--name", "使用這份課表"]);
  see(env, "調整課表");
  see(env, "推 A");
  proof(env, "six-day-sheet", "home");
}

/** @param {NodeJS.ProcessEnv} env */
function driveRpImport(env) {
  click(env, ["--role", "button", "--name", "讀入 RP 備份"]);
  see(env, "讀入 RP 備份");
  see(env, "選擇備份");
  runVerify(["browser", "pick", "--name", "選擇備份", "--file", fixture], env);
  see(env, "讀入 1 個動作、0 間健身房、0 筆紀錄。略過 0 個。");
  runVerify(["storage", "--expect", "自訂平推"], env);
  proof(env, "rp-import", "imported");
}

const DRIVES = {
  "manual-schedule": driveManualSchedule,
  "log-set": driveLogSet,
  "movement-library": driveMovementLibrary,
  gyms: driveGyms,
  "saved-plans": driveSavedPlans,
  "six-day-sheet": driveSixDay,
  "rp-import": driveRpImport,
};

/**
 * @param {string} feature
 * @param {number} index
 * @returns {NodeJS.ProcessEnv}
 */
function featureEnv(feature, index) {
  return {
    ...process.env,
    FITNESS_VERIFY_HOME: `/tmp/fitness-verify-map-${feature}`,
    FITNESS_VERIFY_PORT: String(4180 + index),
    FITNESS_VERIFY_EVIDENCE: evidenceRoot,
  };
}

/**
 * @param {(typeof FEATURES)[number]} feature
 * @param {number} index
 */
function runFeature(feature, index) {
  const env = featureEnv(feature, index);
  runVerify(["cleanup"], env);
  try {
    runVerify(["launch"], env);
    runVerify(["doctor"], env);
    runVerify(["browser", "open"], env);
    DRIVES[feature](env);
    if (feature === "log-set") {
      runVerify(["cleanup"], env);
      const peakEnv = featureEnv("log-set-peak", index + 20);
      runVerify(["cleanup"], peakEnv);
      runVerify(["launch"], peakEnv);
      runVerify(["doctor"], peakEnv);
      runVerify(["browser", "open"], peakEnv);
      driveLogPeak(peakEnv);
      runVerify(["cleanup"], peakEnv);
    }
  } finally {
    runVerify(["cleanup"], env);
  }
}

function currentHead() {
  return execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: repoRoot,
    encoding: "utf8",
  }).trim();
}

/** @param {number} completed */
function writeOutcome(completed) {
  const report = {
    head: currentHead(),
    attempted: FEATURES.length,
    completed,
    features: FEATURES.map((id, index) => ({
      id,
      ok: index < completed,
    })),
  };
  fs.writeFileSync(outcomePath, `${JSON.stringify(report, null, 2)}\n`);
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    assertFeatureFiles();
    fs.mkdirSync(evidenceRoot, { recursive: true });
    let completed = 0;
    writeOutcome(completed);
    for (const [index, feature] of FEATURES.entries()) {
      console.log(`feature ${feature}`);
      runFeature(feature, index);
      completed += 1;
      writeOutcome(completed);
    }
    console.log(`verify map passed ${FEATURES.length} features`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
}
