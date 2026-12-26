import assert from "node:assert/strict";
import test from "node:test";
import { applyMutant, mutantsFor } from "./measure-mutation.mjs";
import { evaluateGates, mutationPercent } from "./mutation-gates.mjs";

test("operator mutants skip strings and comments", () => {
  const source = [
    'const label = "a === b";',
    "// x !== y",
    "const ok = left === right && flag;",
  ].join("\n");
  const mutants = mutantsFor(source);
  assert.deepEqual(
    mutants.map((mutant) => mutant.from),
    ["===", "&&"],
  );
  const first = mutants[0];
  if (!first) throw new Error("mutant");
  assert.equal(applyMutant(source, first).includes("left !== right"), true);
});

test("a mutation score below the floor fails", () => {
  const failures = evaluateGates({
    report: { killed: 8, total: 10 },
    previous: { killed: 9, total: 10 },
    gates: { maxDrop: 0.25, floor: 90 },
  });
  assert.match(failures.join("\n"), /below floor/);
});

test("a mutation drop past maxDrop fails", () => {
  const previous = { killed: 90, total: 100 };
  const current = { killed: 89, total: 100 };
  assert.equal(mutationPercent(90, 100), 90);
  const failures = evaluateGates({
    report: current,
    previous,
    gates: { maxDrop: 0.25, floor: 0 },
  });
  assert.match(failures.join("\n"), /mutation score dropped/);
});
