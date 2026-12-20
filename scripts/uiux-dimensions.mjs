export const DIMENSION_IDS = [
  "textContrast",
  "nonTextContrast",
  "touchSize",
  "dockClearance",
  "occlusion",
  "typeScale",
  "spaceScale",
  "density",
  "choiceLoad",
  "navDepth",
  "taskSteps",
  "backCost",
  "errorRecovery",
  "emptyState",
  "stateVisibility",
  "consistency",
  "a11yName",
  "taskOutcome",
];

export const REQUIRED_SCREENS = [
  "home-empty",
  "manual-days",
  "manual-board-filled",
  "manual-review",
  "home-plan",
  "day",
  "log-picker",
  "log-sets",
  "library-regions",
  "library-chest",
  "library-detail",
  "gyms-empty",
  "plans-empty",
];

export function lin(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function parseRgb(value) {
  const match = String(value).match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!match) return null;
  return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]) };
}

export function relativeLuminance({ r, g, b }) {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrastRatio(foreground, background) {
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export function contrastNeed(fontSize, fontWeight) {
  const weight = Number(fontWeight);
  const large = fontSize >= 24 || (fontSize >= 18.67 && weight >= 600);
  return large ? 3 : 4.5;
}

export function reading(id, unit, value, status, evidence) {
  return { id, unit, value, status, evidence };
}

export function assertReportShape(report) {
  if (!report || typeof report !== "object") {
    throw new Error("report must be an object");
  }
  if ("score" in report || "total" in report || "overall" in report) {
    throw new Error("report must not contain a total score");
  }
  if (!Array.isArray(report.dimensions)) {
    throw new Error("report.dimensions must be an array");
  }
  const ids = report.dimensions.map((item) => item.id);
  for (const id of DIMENSION_IDS) {
    if (ids.filter((item) => item === id).length !== 1) {
      throw new Error(`dimension ${id} must appear exactly once`);
    }
  }
  if (ids.length !== DIMENSION_IDS.length) {
    throw new Error("report has an unknown dimension");
  }
}

function worseNumber(before, after, direction) {
  if (typeof before !== "number" || typeof after !== "number") return false;
  if (direction === "higher") return after + 1e-9 < before;
  if (direction === "lower") return after - 1e-9 > before;
  return false;
}

const DIRECTION = {
  textContrast: "higher",
  nonTextContrast: "higher",
  touchSize: "higher",
  dockClearance: "higher",
  occlusion: "lower",
  typeScale: "same-or-any",
  spaceScale: "same-or-any",
  density: "lower",
  choiceLoad: "lower",
  navDepth: "lower",
  taskSteps: "lower",
  backCost: "lower",
  errorRecovery: "higher",
  emptyState: "higher",
  stateVisibility: "higher",
  consistency: "higher",
  a11yName: "higher",
  taskOutcome: "higher",
};

export function compareReports(before, after) {
  assertReportShape(before);
  assertReportShape(after);
  return DIMENSION_IDS.map((id) => {
    const previous = before.dimensions.find((item) => item.id === id);
    const next = after.dimensions.find((item) => item.id === id);
    if (previous.status === "unmeasured" || next.status === "unmeasured") {
      return { id, before: previous, after: next, change: "incomparable" };
    }
    if (previous.value === next.value && previous.status === next.status) {
      return { id, before: previous, after: next, change: "same" };
    }
    const direction = DIRECTION[id];
    if (direction === "higher" || direction === "lower") {
      if (worseNumber(previous.value, next.value, direction)) {
        return { id, before: previous, after: next, change: "worse" };
      }
      if (previous.value !== next.value) {
        return { id, before: previous, after: next, change: "better" };
      }
    }
    if (previous.status === "pass" && next.status === "fail") {
      return { id, before: previous, after: next, change: "worse" };
    }
    if (previous.status === "fail" && next.status === "pass") {
      return { id, before: previous, after: next, change: "better" };
    }
    return { id, before: previous, after: next, change: "same" };
  });
}

export function regressions(deltas) {
  return deltas.filter((item) => item.change === "worse");
}

export function hardGateFailures(report) {
  const failures = [];
  const dock = report.dimensions.find((item) => item.id === "dockClearance");
  if (typeof dock?.value === "number" && dock.value < 48) {
    failures.push(`dockClearance ${dock.value} is under 48`);
  }
  for (const screen of report.screens ?? []) {
    if ((screen.minControlSide ?? 99) < 24) {
      failures.push(`${screen.scheme}-${screen.name} has a control under 24px`);
    }
    for (const gap of screen.dockBottomGaps ?? []) {
      if (gap < 48) {
        failures.push(`${screen.scheme}-${screen.name} dock gap ${gap} is under 48`);
      }
    }
  }
  const measured = new Set((report.screens ?? []).map((screen) => `${screen.scheme}-${screen.name}`));
  for (const scheme of ["light", "dark"]) {
    for (const name of REQUIRED_SCREENS) {
      if (!measured.has(`${scheme}-${name}`)) {
        failures.push(`missing screen ${scheme}-${name}`);
      }
    }
  }
  return failures;
}
