import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ALLOWED = new Set(['src/ui/screen.tsx', 'src/app/_layout.tsx']);

const IMPORT_PATTERN = /from\s+['"]react-native-safe-area-context['"]/;

function toPosix(root, file) {
  return relative(root, file).split(sep).join('/');
}

function walk(dir, files) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, files);
      continue;
    }
    if (entry.isFile() && (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx'))) {
      files.push(full);
    }
  }
}

export function lintSafeAreaImports(root) {
  const src = join(root, 'src');
  if (!existsSync(src)) return [];
  const files = [];
  walk(src, files);
  const problems = [];
  for (const file of files) {
    const rel = toPosix(root, file);
    const text = readFileSync(file, 'utf8');
    if (!IMPORT_PATTERN.test(text)) continue;
    if (!ALLOWED.has(rel)) problems.push(`${rel}: imports react-native-safe-area-context`);
  }
  return problems;
}

export function lintScreenFrame(source) {
  const problems = [];
  if (!source.includes('screenPadding(')) {
    problems.push('src/ui/screen.tsx: screenPadding is not applied');
  }
  if (!source.includes('edges={FRAME_EDGES}')) {
    problems.push('src/ui/screen.tsx: SafeAreaView does not use FRAME_EDGES');
  }
  const edges = source.match(/const FRAME_EDGES = \[([^\]]*)\]/);
  if (!edges) {
    problems.push('src/ui/screen.tsx: FRAME_EDGES is missing');
  } else if (/\bbottom\b/.test(edges[1])) {
    problems.push('src/ui/screen.tsx: FRAME_EDGES includes bottom');
  }
  return problems;
}

const WINDOW_METRIC = /windowHeight|get\(\s*["']window["']\s*\)/;

export function lintBottomClearance(screenSource, paddingSource) {
  const problems = [];
  if (WINDOW_METRIC.test(paddingSource)) {
    problems.push('src/ui/screen-padding.ts: bottom clearance reads the window metric');
  }
  if (!paddingSource.includes('gapBelowFrame')) {
    problems.push('src/ui/screen-padding.ts: gapBelowFrame is missing');
  }
  if (WINDOW_METRIC.test(screenSource)) {
    problems.push('src/ui/screen.tsx: bottom clearance reads the window metric');
  }
  if (!screenSource.includes('measureInWindow')) {
    problems.push('src/ui/screen.tsx: frame bottom is not measured');
  }
  return problems;
}
