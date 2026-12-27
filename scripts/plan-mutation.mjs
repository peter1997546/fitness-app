#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { baselinePath, loadBaseline } from "./mutation-gates.mjs";
import { planMutation } from "./mutation-plan.mjs";

/**
 * @param {ReturnType<typeof planMutation>} plan
 */
export function printPlan(plan) {
  console.log("mode\taffected\tskipped\tremoved");
  console.log(
    [
      plan.mode,
      plan.affected.length,
      plan.skipped.length,
      plan.removed.length,
    ].join("\t"),
  );
  console.log("path\treasons");
  for (const row of plan.affected) {
    console.log([row.path, row.reasons.join(",")].join("\t"));
  }
  for (const rel of plan.removed) {
    console.log([rel, "file-removed"].join("\t"));
  }
}

/**
 * @param {{
 *   root?: string,
 *   baselineFile?: string,
 * }} [options]
 */
export function main(options = {}) {
  const baselineFile =
    options.baselineFile ?? process.env["MUTATION_BASELINE"] ?? baselinePath;
  const cache = fs.existsSync(baselineFile) ? loadBaseline(baselineFile) : null;
  const plan = planMutation(
    options.root ? { root: options.root, cache } : { cache },
  );
  printPlan(plan);
  return 0;
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  try {
    process.exit(main());
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
