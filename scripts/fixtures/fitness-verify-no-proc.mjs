import fs from "node:fs";

const existsSync = fs.existsSync.bind(fs);
fs.existsSync = (file) => {
  if (String(file).startsWith("/proc/net/tcp")) return false;
  return existsSync(file);
};

const readFileSync = fs.readFileSync.bind(fs);
fs.readFileSync = (file, options) => {
  if (String(file).endsWith("/cmdline")) {
    throw new Error("cmdline");
  }
  return readFileSync(file, options);
};

const readlinkSync = fs.readlinkSync.bind(fs);
fs.readlinkSync = (file, options) => {
  if (String(file).includes("/fd/")) {
    throw new Error("fd");
  }
  return readlinkSync(file, options);
};
