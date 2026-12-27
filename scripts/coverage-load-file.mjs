import { test } from "node:test";

const file = process.env["COVERAGE_LOAD_FILE"];
if (!file) {
  throw new Error("COVERAGE_LOAD_FILE is missing");
}
const target = file;

async function loadTarget() {
  await import(target);
}

test("load", loadTarget);
