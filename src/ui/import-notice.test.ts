import assert from "node:assert/strict";
import { test } from "node:test";
import { importNotice } from "./import-notice";

test("a clean read has no popup", () => {
  assert.equal(
    importNotice({
      failed: null,
      summary: "讀入 2 個動作、1 間健身房。略過 0 個。",
      lines: [],
    }),
    null,
  );
});

test("a long name opens a popup that names the miss", () => {
  const notice = importNotice({
    failed: null,
    summary: "讀入 1 個動作、0 間健身房。略過 1 個。",
    lines: ["這是一個很長的動作名稱 名稱太長"],
  });
  assert.equal(notice?.title, "讀入沒有完成");
  assert.match(notice?.body ?? "", /名稱太長/);
  assert.match(notice?.body ?? "", /略過 1 個/);
});

test("a file that cannot be read says the read failed", () => {
  assert.deepEqual(importNotice({ failed: "unread", summary: "", lines: [] }), {
    title: "讀入失敗",
    body: "讀不到這個檔案",
  });
  assert.deepEqual(importNotice({ failed: "bad", summary: "", lines: [] }), {
    title: "讀入失敗",
    body: "這不是 RP 備份",
  });
});
