import { readFileSync } from "node:fs";
import type { Settings } from "./config.ts";
import { listFiles } from "./files.ts";
import { publicFinding, type Measurement } from "./findings.ts";
import { regressions } from "./metrics.ts";
import { inspect } from "./inspect.ts";
import { Batch, isTest } from "./lint.ts";
import { duplicates, type Implementation } from "./reuse.ts";
import { uiFindings } from "./ui-scan.ts";

type Selection = ReturnType<typeof listFiles>;
type Analysis = ReturnType<typeof inspect>;
type Pair = { current: Analysis; prior?: Analysis };

function newBodies(before: Implementation[], after: Implementation[]) {
  const anchors = new Set<string>();
  for (const kind of ["exact", "normalized"] as const) {
    const old = Map.groupBy(before, (item) => item[kind]);
    for (const [key, items] of Map.groupBy(after, (item) => item[kind])) {
      if (items.length > (old.get(key)?.length ?? 0)) {
        anchors.add(items[0].anchor);
      }
    }
  }
  return [...anchors];
}

function original(sources: Map<string, string>, path: string) {
  const value = sources.get(path);
  if (value === undefined) {
    throw new Error(`Missing baseline for ${path}`);
  }
  return value;
}

function context(
  selection: Selection,
  settings: Settings,
  before: Implementation[],
  after: Implementation[],
) {
  const removed: Analysis[] = [];
  const { changes, files, sources } = selection;
  if (!sources || !changes) {
    return removed;
  }
  for (const [path, old] of changes) {
    if (old && !files.has(path)) {
      const previous = inspect(old, original(sources, old), settings);
      removed.push(previous);
      before.push(...previous.implementations);
    }
  }
  const anchors = newBodies(before, after);
  if (!anchors.length) {
    return removed;
  }
  for (const path of files) {
    if (changes.has(path) || isTest(path) || path.endsWith(".json")) {
      continue;
    }
    const source = readFileSync(path, "utf8");
    if (anchors.some((value) => source.includes(value))) {
      const { implementations } = inspect(path, source, settings);
      before.push(...implementations);
      after.push(...implementations);
    }
  }
  return removed;
}

function summarize(pairs: Pair[], selection: Selection, settings: Settings) {
  const before: Implementation[] = [];
  const after: Implementation[] = [];
  let ignored = 0;
  const hits: Measurement[] = [];
  for (const { current, prior } of pairs) {
    const delta = regressions(prior?.report.entries ?? [], current.report.entries);
    hits.push(...delta);
    ignored += current.report.entries.length - delta.length;
    after.push(...current.implementations);
    for (const item of prior?.implementations ?? []) {
      before.push({ ...item, path: current.report.path });
    }
  }
  const removed = context(selection, settings, before, after);
  hits.push(...duplicates(before, after, settings));
  hits.push(...uiFindings(pairs, removed, selection, settings));
  const findings = hits
    .map(publicFinding)
    .sort((a, b) => a.path.localeCompare(b.path, "en") || a.line - b.line || a.column - b.column);
  const errors = findings.filter((item) => item.severity === "error").length;
  return { scanned: pairs.length, ignored, errors, warnings: findings.length - errors, findings };
}

async function analyze(batch: Batch, path: string, source: string, settings: Settings) {
  const result = inspect(path, source, settings);
  batch.add(result, source);
  if (settings.levels.format !== "off" && !path.endsWith(".json")) {
    const { format } = await import("oxfmt");
    const formatted = await format(path, source);
    if (formatted.errors.length) {
      throw new Error(`${path}: ${formatted.errors[0].message}`);
    }
    if (formatted.code !== source) {
      result.report.add("format", { line: 1, column: 0 }, "Format this file with Oxfmt defaults.");
    }
  }
  return result;
}

export async function scan(settings: Settings, base?: string) {
  const selection = listFiles(settings, base);
  const { files, changes, sources } = selection;
  const batch = new Batch();
  const pairs: Pair[] = [];
  try {
    for (const path of files) {
      if (changes && !changes.has(path)) {
        continue;
      }
      const current = await analyze(batch, path, readFileSync(path, "utf8"), settings);
      const old = changes?.get(path);
      const prior =
        old && sources ? await analyze(batch, old, original(sources, old), settings) : undefined;
      pairs.push({ current, prior });
    }
    batch.lint(settings);
  } finally {
    batch.close();
  }
  return summarize(pairs, selection, settings);
}
