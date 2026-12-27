import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { withIsolatedV8 } from "./isolate-v8-coverage.mjs";
import { measureMutation } from "./measure-mutation.mjs";
import { loadPins } from "./apk/plan.mjs";

const repoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const pins = loadPins(
  fs.readFileSync(path.join(repoRoot, "scripts/apk/pins.json"), "utf8"),
);

/**
 * @param {http.RequestListener} listener
 * @returns {Promise<{ url: string, close: () => Promise<void> }>}
 */
function listen(listener) {
  const server = http.createServer(listener);
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        reject(new Error("server address"));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise((done, failClose) => {
            server.close((error) => (error ? failClose(error) : done()));
          }),
      });
    });
  });
}

/**
 * @param {string} dir
 * @param {string} name
 * @param {string} body
 */
function writeFile(dir, name, body) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return file;
}

/**
 * @param {string[]} args
 * @param {{ timeout?: number }} [options]
 * @returns {Promise<{ status: number | null, stdout: string, stderr: string }>}
 */
function runNode(args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, options.timeout ?? 20000);
    child.on("error", reject);
    child.on("exit", (status) => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

test("isolated V8 coverage restores a missing parent directory", async () => {
  const previous = process.env["NODE_V8_COVERAGE"];
  delete process.env["NODE_V8_COVERAGE"];
  try {
    const value = await withIsolatedV8(() => 7);
    assert.equal(value, 7);
    assert.equal(process.env["NODE_V8_COVERAGE"], undefined);
  } finally {
    if (previous === undefined) delete process.env["NODE_V8_COVERAGE"];
    else process.env["NODE_V8_COVERAGE"] = previous;
  }
});

test("assembleReport rejects a dimension id the builder does not return", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import {
  DIMENSION_IDS,
  assembleReport,
  readSourceMetrics,
} from ${JSON.stringify(path.join(repoRoot, "scripts/measure-uiux.mjs"))};
DIMENSION_IDS.push("not-a-dimension");
try {
  assembleReport({
    measuredAt: "2026-12-20T00:00:00.000Z",
    screens: [],
    live: {
      minNonTextContrast: 4,
      failingNonTextCount: 0,
      minTouchSide: 44,
      undersized44Count: 0,
      undersized24Count: 0,
      maxChoiceCount: 6,
      maxBackCost: 3,
      choicesMissingSelected: 0,
      unnamedControlCount: 0,
    },
    source: readSourceMetrics(${JSON.stringify(repoRoot)}),
    taskOutcome: { completed: 7, attempted: 7 },
  });
  process.exit(2);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}`,
    ],
    { encoding: "utf8", timeout: 15000 },
  );
  assert.notEqual(result.status, 0);
  assert.match(
    `${result.stdout}${result.stderr}`,
    /missing dimension not-a-dimension/,
  );
});

test("mutation CLI prints an Error message from the checker", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-cli-error-"));
  try {
    const preload = writeFile(
      dir,
      "hide-baseline.mjs",
      `import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const orig = fs.existsSync;
fs.existsSync = function (file) {
  if (String(file).includes("mutation-baseline.json")) return false;
  return orig.call(this, file);
};
syncBuiltinESMExports();
`,
    );
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        path.join(repoRoot, "scripts/check-mutation.mjs"),
        "--incremental",
      ],
      { cwd: repoRoot, encoding: "utf8", timeout: 20000 },
    );
    assert.notEqual(result.status, 0);
    assert.match(
      `${result.stdout}${result.stderr}`,
      /Missing .*mutation-baseline/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation CLI prints a thrown string from the checker", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-cli-string-"));
  try {
    const preload = writeFile(
      dir,
      "throw-baseline.mjs",
      `import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const orig = fs.readFileSync;
fs.readFileSync = function (file, ...rest) {
  if (String(file).includes("mutation-baseline.json")) throw "mutation-string";
  return orig.call(this, file, ...rest);
};
syncBuiltinESMExports();
`,
    );
    const result = spawnSync(
      process.execPath,
      [
        "--import",
        preload,
        path.join(repoRoot, "scripts/check-mutation.mjs"),
        "--incremental",
      ],
      { cwd: repoRoot, encoding: "utf8", timeout: 20000 },
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /mutation-string/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation scoring treats a vanished test file as a failed run", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-vanish-"));
  try {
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
      "export function same(left: number, right: number) {\n  return left === right;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      `import fs from "node:fs";
import test from "node:test";
test("vanish", () => {
  fs.rmSync(new URL("./flag.test.ts", import.meta.url));
});
`,
    );
    const report = await withIsolatedV8(() => measureMutation({ root: dir }));
    assert.equal(report.planned >= 1, true);
    assert.equal(report.killed >= 1, true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation scoring fails when node disappears after the baseline", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-nonode-"));
  const bin = path.join(dir, "bin");
  try {
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "scripts", "unit"), { recursive: true });
    fs.mkdirSync(bin, { recursive: true });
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
      "export function same(left: number, right: number) {\n  return left === right;\n}\n",
    );
    fs.writeFileSync(
      path.join(dir, "src", "flag.test.ts"),
      'import test from "node:test";\nimport { same } from "./flag.ts";\ntest("same", () => { same(1, 1); });\n',
    );
    const wrapper = path.join(bin, "node");
    fs.writeFileSync(
      wrapper,
      `#!/bin/sh
count_file=${JSON.stringify(path.join(dir, "count"))}
n=0
if [ -f "$count_file" ]; then n=$(cat "$count_file"); fi
n=$((n + 1))
echo "$n" > "$count_file"
if [ "$n" -eq 1 ]; then
  ${JSON.stringify(process.execPath)} "$@"
  status=$?
  /bin/rm -f ${JSON.stringify(wrapper)}
  exit $status
fi
exit 127
`,
    );
    fs.chmodSync(wrapper, 0o755);
    const child = writeFile(
      dir,
      "run.mjs",
      `import { measureMutation } from ${JSON.stringify(path.join(repoRoot, "scripts/measure-mutation.mjs"))};
const report = await measureMutation({ root: ${JSON.stringify(dir)} });
if (!(report.killed >= 1)) process.exit(2);
`,
    );
    const result = spawnSync(process.execPath, [child], {
      encoding: "utf8",
      timeout: 30000,
      env: { ...process.env, PATH: `${bin}:/bin` },
    });
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("mutation timeout still stops a hang when group kill throws", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mutation-kill-"));
  try {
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
    const child = writeFile(
      dir,
      "run.mjs",
      `const orig = process.kill.bind(process);
process.kill = (pid, signal) => {
  if (typeof pid === "number" && pid < 0) throw new Error("no group");
  return orig(pid, signal);
};
const { measureMutation } = await import(${JSON.stringify(path.join(repoRoot, "scripts/measure-mutation.mjs"))});
const report = await measureMutation({ root: ${JSON.stringify(dir)} });
if (!(report.killed >= 1)) process.exit(2);
`,
    );
    const result = spawnSync(process.execPath, [child], {
      encoding: "utf8",
      timeout: 45000,
    });
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("build-apk main fails when prebuild omits the NDK version", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-nondk-"));
  try {
    fs.writeFileSync(path.join(root, "package-lock.json"), "{}\n");
    const expoCli = path.join(root, "node_modules", "expo", "bin", "cli");
    fs.mkdirSync(path.dirname(expoCli), { recursive: true });
    fs.writeFileSync(
      expoCli,
      `import fs from "node:fs";
import path from "node:path";
const android = path.join(process.cwd(), "android", "app");
fs.mkdirSync(android, { recursive: true });
fs.writeFileSync(path.join(android, "build.gradle"), "android {}\\n");
`,
    );
    const later = Date.now() / 1000 + 10;
    fs.utimesSync(path.join(root, "node_modules"), later, later);
    const jdkHome = path.join(root, ".toolchain", "jdk");
    fs.mkdirSync(path.join(jdkHome, "bin"), { recursive: true });
    fs.writeFileSync(
      path.join(jdkHome, "bin", "java"),
      "#!/bin/sh\necho 'openjdk version \"17.0.1\"' >&2\n",
    );
    fs.chmodSync(path.join(jdkHome, "bin", "java"), 0o755);
    const sdk = path.join(root, "sdk");
    for (const dir of [
      ["platforms", "android-37.0"],
      ["platforms", "android-37"],
      ["build-tools", "37.0.0"],
      ["platform-tools"],
      ["cmake", "3.22.1"],
      ["ndk", "27.1.12297006"],
      ["cmdline-tools", "latest", "bin"],
    ]) {
      fs.mkdirSync(path.join(sdk, ...dir), { recursive: true });
    }
    fs.writeFileSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
      "#!/bin/sh\nexit 0\n",
    );
    fs.chmodSync(
      path.join(sdk, "cmdline-tools", "latest", "bin", "sdkmanager"),
      0o755,
    );
    const result = spawnSync(
      process.execPath,
      [path.join(repoRoot, "scripts/apk/build-apk.mjs")],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          BUILD_APK_ROOT: root,
          ANDROID_HOME: sdk,
          JAVA_HOME: jdkHome,
        },
      },
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /NDK version/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("build-apk CLI catch prints Error and string throws", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-main-catch-"));
  try {
    for (const thrown of [
      'throw new Error("apk-error")',
      'throw "apk-string"',
    ]) {
      const preload = writeFile(
        dir,
        "throw-pins.mjs",
        `import fs from "node:fs";
import { syncBuiltinESMExports } from "node:module";
const orig = fs.readFileSync;
fs.readFileSync = function (file, ...rest) {
  if (String(file).endsWith("pins.json")) ${thrown};
  return orig.call(this, file, ...rest);
};
syncBuiltinESMExports();
`,
      );
      const result = spawnSync(
        process.execPath,
        ["--import", preload, path.join(repoRoot, "scripts/apk/build-apk.mjs")],
        { encoding: "utf8", timeout: 15000 },
      );
      assert.notEqual(result.status, 0);
      assert.match(`${result.stdout}${result.stderr}`, /apk-error|apk-string/);
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("downloadFile treats a missing status code as zero", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-status-zero-"));
  const server = await listen((_request, response) => {
    response.writeHead(200);
    response.end("ok");
  });
  try {
    const preload = writeFile(
      dir,
      "status-zero.mjs",
      `import http from "node:http";
import { syncBuiltinESMExports } from "node:module";
const orig = http.get;
http.get = function (...args) {
  const req = orig.apply(this, args);
  const emit = req.emit.bind(req);
  req.emit = (event, response, ...rest) => {
    if (event === "response" && response) response.statusCode = 0;
    return emit(event, response, ...rest);
  };
  return req;
};
syncBuiltinESMExports();
`,
    );
    const dest = path.join(dir, "out.txt");
    const result = await runNode(
      [
        "--import",
        preload,
        "--input-type=module",
        "-e",
        `import { downloadFile } from ${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))};
try {
  await downloadFile(${JSON.stringify(`${server.url}/file`)}, ${JSON.stringify(dest)});
  process.exit(2);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}`,
      ],
      { timeout: 10000 },
    );
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /status 0/);
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("win32 JDK and command-line tools use .exe and .bat names", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-win-fetch-"));
  try {
    const payload = path.join(root, "payload", "jdk-17", "bin");
    fs.mkdirSync(payload, { recursive: true });
    fs.writeFileSync(
      path.join(payload, "java.exe"),
      "#!/bin/sh\necho 'openjdk version \"17.0.1\"' >&2\n",
    );
    fs.chmodSync(path.join(payload, "java.exe"), 0o755);
    const jdkZip = path.join(root, "jdk.zip");
    const packedJdk = spawnSync(
      "tar",
      ["-cf", jdkZip, "-C", path.join(root, "payload"), "jdk-17"],
      { encoding: "utf8" },
    );
    assert.equal(packedJdk.status, 0, packedJdk.stderr);
    const toolsBin = path.join(root, "tools", "cmdline-tools", "bin");
    fs.mkdirSync(toolsBin, { recursive: true });
    fs.writeFileSync(
      path.join(toolsBin, "sdkmanager.bat"),
      "#!/bin/sh\nexit 0\n",
    );
    fs.chmodSync(path.join(toolsBin, "sdkmanager.bat"), 0o755);
    const toolsZip = path.join(root, "tools.zip");
    const packedTools = spawnSync(
      "tar",
      ["-cf", toolsZip, "-C", path.join(root, "tools"), "cmdline-tools"],
      { encoding: "utf8" },
    );
    assert.equal(packedTools.status, 0, packedTools.stderr);
    const jdkHome = path.join(root, "jdk-home");
    fs.mkdirSync(path.join(jdkHome, "bin"), { recursive: true });
    fs.writeFileSync(
      path.join(jdkHome, "bin", "java.exe"),
      `#!/bin/sh
cat >/dev/null
sdk=""
licenses=0
for arg in "$@"; do
  case "$arg" in
    --sdk_root=*) sdk=\${arg#--sdk_root=} ;;
    --licenses) licenses=1 ;;
  esac
done
if [ -z "$sdk" ]; then exit 2; fi
if [ "$licenses" -eq 1 ]; then
  mkdir -p "$sdk/licenses"
  echo license > "$sdk/licenses/android-sdk-license"
fi
exit 0
`,
    );
    fs.chmodSync(path.join(jdkHome, "bin", "java.exe"), 0o755);
    const jdkServer = await listen((_request, response) => {
      response.writeHead(200);
      response.end(fs.readFileSync(jdkZip));
    });
    const toolsServer = await listen((_request, response) => {
      response.writeHead(200);
      response.end(fs.readFileSync(toolsZip));
    });
    try {
      const child = writeFile(
        root,
        "run.mjs",
        `Object.defineProperty(process, "platform", { value: "win32" });
const fetch = await import(${JSON.stringify(path.join(repoRoot, "scripts/apk/fetch.mjs"))});
const pins = ${JSON.stringify(pins)};
pins.jdk.winX64ZipUrl = ${JSON.stringify(`${jdkServer.url}/jdk.zip`)};
pins.android.cmdlineToolsWinZipUrl = ${JSON.stringify(`${toolsServer.url}/tools.zip`)};
const dest = await fetch.ensureJdk(
  ${JSON.stringify(root)},
  pins,
  { use: "download", download: true },
  { jdk: {} },
);
if (!dest.endsWith("jdk")) process.exit(2);
const sdkRoot = ${JSON.stringify(path.join(root, "fetched-sdk"))};
await fetch.ensureSdk(
  ${JSON.stringify(root)},
  pins,
  {
    rootId: "fetched",
    install: [],
    fetchCmdlineTools: true,
    ensurePlatformAlias: false,
    error: null,
  },
  { sdkRoots: [{ id: "fetched", path: sdkRoot }] },
  ${JSON.stringify(jdkHome)},
);
`,
      );
      const result = await runNode([child], { timeout: 20000 });
      assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
      assert.equal(
        fs.existsSync(
          path.join(root, pins.toolchainDir, "jdk", "bin", "java.exe"),
        ),
        true,
      );
    } finally {
      await jdkServer.close();
      await toolsServer.close();
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
