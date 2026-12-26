import assert from "node:assert/strict";
import test from "node:test";
import { evaluateGates, loadGates } from "./scripts-coverage-gates.mjs";

const gates = loadGates();

test("the committed floors are numbers at or above zero", () => {
  assert.equal(typeof gates.lines, "number");
  assert.equal(typeof gates.branches, "number");
  assert.equal(typeof gates.functions, "number");
  assert.ok(gates.lines >= 0);
  assert.ok(gates.branches >= 0);
  assert.ok(gates.functions >= 0);
});

test("coverage under a floor fails the scripts gate", () => {
  const failures = evaluateGates({
    report: {
      lines: gates.lines - 0.01,
      branches: gates.branches,
      functions: gates.functions,
    },
    gates,
  });
  assert.match(failures.join("\n"), /lines coverage/);
});

test("coverage at the floor stays inside the scripts gate", () => {
  assert.deepEqual(
    evaluateGates({
      report: {
        lines: gates.lines,
        branches: gates.branches,
        functions: gates.functions,
      },
      gates,
    }),
    [],
  );
});
