export type ImportNotice = {
  readonly title: "讀入失敗" | "讀入沒有完成";
  readonly body: string;
};

export function importNotice(input: {
  readonly failed: "unread" | "bad" | null;
  readonly summary: string;
  readonly lines: readonly string[];
}): ImportNotice | null {
  if (input.failed === "unread")
    return { title: "讀入失敗", body: "讀不到這個檔案" };
  if (input.failed === "bad")
    return { title: "讀入失敗", body: "這不是 RP 備份" };
  if (input.lines.length === 0) return null;
  return {
    title: "讀入沒有完成",
    body: [input.summary, ...input.lines].join("\n"),
  };
}
