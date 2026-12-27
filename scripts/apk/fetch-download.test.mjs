import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { downloadFile, extractZip, linkPlatformAlias } from "./fetch.mjs";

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
