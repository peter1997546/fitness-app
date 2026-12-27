import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  isRemapArtifactBranch,
  isRemapArtifactStatement,
  readProductCoverage,
} from "./product-coverage.mjs";

test("line-one helpers, function names, and last-line closers are remap artifacts", () => {
  const lines = [
    'import { localToday } from "./date";',
    "export function localToday(now) {",
    "  return now;",
    "}",
  ];
  assert.equal(
    isRemapArtifactBranch(lines, 4, "}", {
      loc: { start: { line: 1, column: 0 }, end: { line: 1, column: 6 } },
    }),
    true,
  );
  assert.equal(
    isRemapArtifactBranch(lines, 4, "}", {
      loc: { start: { line: 2, column: 16 }, end: { line: 2, column: 26 } },
    }),
    true,
  );
  assert.equal(
    isRemapArtifactBranch(lines, 4, "}", {
      loc: { start: { line: 4, column: 0 }, end: { line: 4, column: 1 } },
    }),
    true,
  );
  assert.equal(
    isRemapArtifactBranch(lines, 4, "}", {
      loc: { start: { line: 3, column: 2 }, end: { line: 3, column: 13 } },
    }),
    false,
  );
  assert.equal(
    isRemapArtifactStatement(lines, 4, "}", { start: { line: 4 } }),
    true,
  );
  assert.equal(
    isRemapArtifactStatement(lines, 4, "}", { start: { line: 3 } }),
    false,
  );
});

test("an uncovered product branch stays in the filtered totals", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "product-coverage-"));
  const filePath = path.join(dir, "sample.ts");
  fs.writeFileSync(
    filePath,
    ["export function flag(ok) {", "  return ok ? 1 : 0;", "}", ""].join("\n"),
  );
  fs.writeFileSync(
    path.join(dir, "coverage-final.json"),
    JSON.stringify({
      [filePath]: {
        statementMap: {
          0: { start: { line: 2, column: 2 }, end: { line: 2, column: 21 } },
          1: { start: { line: 3, column: 0 }, end: { line: 3, column: 1 } },
        },
        s: { 0: 1, 1: 0 },
        branchMap: {
          0: {
            loc: { start: { line: 1, column: 0 }, end: { line: 1, column: 6 } },
            locations: [
              { start: { line: 1, column: 0 }, end: { line: 1, column: 6 } },
            ],
          },
          1: {
            loc: {
              start: { line: 2, column: 9 },
              end: { line: 2, column: 21 },
            },
            locations: [
              { start: { line: 2, column: 9 }, end: { line: 2, column: 14 } },
              { start: { line: 2, column: 17 }, end: { line: 2, column: 18 } },
            ],
          },
        },
        b: { 0: [0], 1: [1, 0] },
      },
    }),
  );
  try {
    const report = readProductCoverage(dir, dir);
    assert.equal(report.statements.covered, 1);
    assert.equal(report.statements.total, 1);
    assert.equal(report.lines.covered, 1);
    assert.equal(report.lines.total, 1);
    assert.equal(report.branches.covered, 1);
    assert.equal(report.branches.total, 2);
    assert.equal(report.files[0]?.pct, 50);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
