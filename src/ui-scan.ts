import { readFileSync } from "node:fs";
import type { Settings } from "./config.ts";
import type { listFiles } from "./files.ts";
import { Report } from "./findings.ts";
import type { inspect } from "./inspect.ts";
import { isTest } from "./lint.ts";
import { regressions } from "./metrics.ts";
import { parse } from "./tree.ts";
import { missingLabels, uiText, type UiText } from "./ui.ts";

type Selection = ReturnType<typeof listFiles>;
type Analysis = ReturnType<typeof inspect>;

class Snapshot {
  readonly references: string[] = [];
  readonly tests = new Map<string, UiText>();

  add(path: string, ui?: UiText, key = path) {
    if (!ui) {
      return;
    }
    if (!isTest(path)) {
      this.references.push(ui.references);
    } else if (ui.checks.length) {
      this.tests.set(key, ui);
    }
  }

  findings(settings: Settings) {
    const application = this.references.join("\0");
    const findings = [];
    for (const [path, suite] of this.tests) {
      const report = new Report(path, settings);
      for (const { label, at } of missingLabels(suite, application)) {
        report.add(
          "no-stale-ui-assertion",
          at,
          "No UI text or test data matches " +
            JSON.stringify(label) +
            ". Remove the obsolete check or use the actual fixture.",
          JSON.stringify([path, label]),
        );
      }
      findings.push(...report.entries);
    }
    return findings;
  }
}

function unchanged(path: string, test: boolean) {
  const source = readFileSync(path, "utf8");
  if (test && !source.includes("query")) {
    return;
  }
  try {
    return uiText(parse(path, source).nodes, test);
  } catch {
    return undefined;
  }
}

function addContext(selection: Selection, before: Snapshot, after: Snapshot) {
  const { files, changes, sources } = selection;
  if (!changes || !sources) {
    return;
  }
  const pending = [];
  for (const path of files) {
    if (changes.has(path) || /\.(json|vue|astro|svelte)$/.test(path)) {
      continue;
    }
    if (isTest(path)) {
      const suite = unchanged(path, true);
      before.add(path, suite);
      after.add(path, suite);
    } else {
      pending.push(path);
    }
  }
  if (!after.tests.size) {
    return;
  }
  for (const path of pending) {
    const ui = unchanged(path, false);
    before.add(path, ui);
    after.add(path, ui);
  }
}

export function uiFindings(
  pairs: { current: Analysis; prior?: Analysis }[],
  removed: Analysis[],
  selection: Selection,
  settings: Settings,
) {
  if (settings.levels["no-stale-ui-assertion"] === "off") {
    return [];
  }
  const before = new Snapshot();
  const after = new Snapshot();
  for (const previous of removed) {
    before.add(previous.report.path, previous.ui);
  }
  for (const { current, prior } of pairs) {
    after.add(current.report.path, current.ui);
    if (prior) {
      before.add(prior.report.path, prior.ui, current.report.path);
    }
  }
  addContext(selection, before, after);
  return regressions(before.findings(settings), after.findings(settings));
}
