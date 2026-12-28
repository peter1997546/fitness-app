import fs from "node:fs";

const hidden = new Set([
  "/usr/local/bin/google-chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
]);
const existsSync = fs.existsSync.bind(fs);
fs.existsSync = (file) => {
  if (hidden.has(String(file))) return false;
  return existsSync(file);
};
