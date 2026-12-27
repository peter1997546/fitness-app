import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  downloadFile,
  ensureJdk,
  ensureSdk,
  extractZip,
  linkPlatformAlias,
} from "./fetch.mjs";
import { loadPins } from "./plan.mjs";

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
          new Promise((done, fail) => {
            server.close((error) => (error ? fail(error) : done()));
          }),
      });
    });
  });
}

test("downloadFile writes the response body and extractZip unpacks it", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-fetch-"));
  const payload = path.join(dir, "payload");
  fs.mkdirSync(payload);
  fs.writeFileSync(path.join(payload, "hello.txt"), "hello\n");
  const zipPath = path.join(dir, "payload.zip");
  const packed = spawnSync(
    "tar",
    ["-cf", zipPath, "-C", payload, "hello.txt"],
    {
      encoding: "utf8",
    },
  );
  assert.equal(packed.status, 0, packed.stderr);
  const server = await listen((request, response) => {
    if (request.url === "/redirect") {
      response.writeHead(302, { location: "/file" });
      response.end();
      return;
    }
    if (request.url === "/missing") {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200);
    response.end(fs.readFileSync(zipPath));
  });
  try {
    const downloaded = path.join(dir, "out", "payload.zip");
    await downloadFile(`${server.url}/redirect`, downloaded);
    assert.equal(fs.existsSync(downloaded), true);
    const extract = path.join(dir, "extract");
    extractZip(downloaded, extract);
    assert.equal(
      fs.readFileSync(path.join(extract, "hello.txt"), "utf8"),
      "hello\n",
    );
    await assert.rejects(
      () =>
        downloadFile(`${server.url}/missing`, path.join(dir, "missing.zip")),
      /Download failed with status 404/,
    );
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("downloadFile follows a long redirect chain and reports a refused connection", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-fetch-redir-"));
  const server = await listen((request, response) => {
    const hop = Number((request.url || "/0").slice(1));
    if (hop < 6) {
      response.writeHead(302, { location: `/${hop + 1}` });
      response.end();
      return;
    }
    response.writeHead(200);
    response.end("ok");
  });
  try {
    await assert.rejects(
      () => downloadFile(`${server.url}/0`, path.join(dir, "too-many.bin")),
      /Too many redirects/,
    );
    await assert.rejects(
      () =>
        downloadFile("http://127.0.0.1:1/missing", path.join(dir, "no.bin")),
      /ECONNREFUSED|connect/,
    );
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("extractZip rejects an archive tar and powershell cannot unpack", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "apk-extract-bad-"));
  try {
    const zipPath = path.join(dir, "bad.zip");
    fs.writeFileSync(zipPath, "not-an-archive");
    assert.throws(() => extractZip(zipPath, path.join(dir, "out")), /extract/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("ensureJdk uses a present home and installs a downloaded archive", async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));
  await assert.rejects(
    () =>
      ensureJdk(
        os.tmpdir(),
        pins,
        { use: "system", download: false },
        { jdk: { system: { major: 17 } } },
      ),
    /home directory is missing/,
  );
  const used = await ensureJdk(
    os.tmpdir(),
    pins,
    { use: "system", download: false },
    { jdk: { system: { major: 17, home: "/usr" } } },
  );
  assert.equal(used, "/usr");

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-jdk-"));
  const payload = path.join(root, "payload", "jdk-17", "bin");
  fs.mkdirSync(payload, { recursive: true });
  const java = path.join(payload, "java");
  fs.writeFileSync(java, "#!/bin/sh\necho 'openjdk version \"17.0.1\"' >&2\n");
  fs.chmodSync(java, 0o755);
  const zipPath = path.join(root, "jdk.zip");
  const packed = spawnSync(
    "tar",
    ["-cf", zipPath, "-C", path.join(root, "payload"), "jdk-17"],
    { encoding: "utf8" },
  );
  assert.equal(packed.status, 0, packed.stderr);
  const server = await listen((_request, response) => {
    response.writeHead(200);
    response.end(fs.readFileSync(zipPath));
  });
  try {
    const localPins = structuredClone(pins);
    localPins.jdk.winX64ZipUrl = `${server.url}/jdk.zip`;
    const dest = await ensureJdk(
      root,
      localPins,
      { use: "download", download: true },
      { jdk: {} },
    );
    assert.equal(dest, path.join(root, pins.toolchainDir, "jdk"));
    assert.equal(fs.existsSync(path.join(dest, "bin", "java")), true);
  } finally {
    await server.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("ensureSdk skips a complete tree, links the alias, and fetches command-line tools", async () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const pins = loadPins(fs.readFileSync(path.join(here, "pins.json"), "utf8"));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "apk-sdk-fetch-"));
  const sdkRoot = path.join(root, "android-sdk");
  const jdkHome = path.join(root, "jdk");
  try {
    fs.mkdirSync(path.join(sdkRoot, "platforms", "android-37.0"), {
      recursive: true,
    });
    const skip = await ensureSdk(
      root,
      pins,
      {
        rootId: "toolchain",
        install: [],
        fetchCmdlineTools: false,
        ensurePlatformAlias: true,
        error: null,
      },
      { sdkRoots: [{ id: "toolchain", path: sdkRoot }] },
      jdkHome,
    );
    assert.equal(skip, sdkRoot);
    assert.equal(
      fs.existsSync(path.join(sdkRoot, "platforms", "android-37")),
      true,
    );

    await assert.rejects(
      () =>
        ensureSdk(
          root,
          pins,
          {
            rootId: "missing",
            install: [],
            fetchCmdlineTools: false,
            ensurePlatformAlias: false,
            error: "no sdk",
          },
          { sdkRoots: [] },
          jdkHome,
        ),
      /no sdk/,
    );
    await assert.rejects(
      () =>
        ensureSdk(
          root,
          pins,
          {
            rootId: "missing",
            install: [],
            fetchCmdlineTools: false,
            ensurePlatformAlias: false,
            error: null,
          },
          { sdkRoots: [] },
          jdkHome,
        ),
      /no directory/,
    );

    const tools = path.join(root, "tools", "cmdline-tools", "bin");
    fs.mkdirSync(tools, { recursive: true });
    fs.writeFileSync(path.join(tools, "sdkmanager"), "#!/bin/sh\nexit 0\n");
    fs.chmodSync(path.join(tools, "sdkmanager"), 0o755);
    const zipPath = path.join(root, "tools.zip");
    const packed = spawnSync(
      "tar",
      ["-cf", zipPath, "-C", path.join(root, "tools"), "cmdline-tools"],
      { encoding: "utf8" },
    );
    assert.equal(packed.status, 0, packed.stderr);
    fs.mkdirSync(path.join(jdkHome, "bin"), { recursive: true });
    fs.writeFileSync(
      path.join(jdkHome, "bin", "java"),
      `#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
const stdin = fs.readFileSync(0, "utf8");
const args = process.argv.slice(2);
const accepted = stdin.split(/\\r?\\n/).includes("y");
const sdkArg = args.find((arg) => arg.startsWith("--sdk_root="));
if (!accepted || !sdkArg) process.exit(2);
const sdk = sdkArg.slice("--sdk_root=".length);
if (args.includes("--licenses")) {
  const file = path.join(sdk, "licenses", "android-sdk-license");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, "license\\n");
}
`,
    );
    fs.chmodSync(path.join(jdkHome, "bin", "java"), 0o755);
    const server = await listen((_request, response) => {
      response.writeHead(200);
      response.end(fs.readFileSync(zipPath));
    });
    try {
      const localPins = structuredClone(pins);
      localPins.android.cmdlineToolsWinZipUrl = `${server.url}/tools.zip`;
      const fetchedRoot = path.join(root, "fetched-sdk");
      await ensureSdk(
        root,
        localPins,
        {
          rootId: "fetched",
          install: [],
          fetchCmdlineTools: true,
          ensurePlatformAlias: false,
          error: null,
        },
        { sdkRoots: [{ id: "fetched", path: fetchedRoot }] },
        jdkHome,
      );
      assert.equal(
        fs.existsSync(
          path.join(
            fetchedRoot,
            "cmdline-tools",
            "latest",
            "bin",
            "sdkmanager",
          ),
        ),
        true,
      );
    } finally {
      await server.close();
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("linkPlatformAlias links a missing alias onto the target platform", () => {
  const sdk = fs.mkdtempSync(path.join(os.tmpdir(), "apk-alias-"));
  try {
    fs.mkdirSync(path.join(sdk, "platforms", "android-37.0"), {
      recursive: true,
    });
    assert.equal(
      linkPlatformAlias(sdk, { name: "android-37", target: "android-37.0" }),
      true,
    );
    assert.equal(
      fs.existsSync(path.join(sdk, "platforms", "android-37")),
      true,
    );
    assert.equal(
      linkPlatformAlias(sdk, { name: "android-37", target: "android-37.0" }),
      false,
    );
  } finally {
    fs.rmSync(sdk, { recursive: true, force: true });
  }
});
