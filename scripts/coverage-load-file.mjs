import { test } from "node:test";

const file = process.env["COVERAGE_LOAD_FILE"];
if (!file) {
  throw new Error("COVERAGE_LOAD_FILE is missing");
}

test("load", async () => {
  await import(file);
});
