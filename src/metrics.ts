export interface Metric {
  key: string;
  amount: number;
}

function byMagnitude<T extends Metric>(entries: readonly T[]) {
  return entries.toSorted((a, b) => b.amount - a.amount);
}

export function regressions<T extends Metric>(before: readonly T[], after: readonly T[]) {
  const previous = Map.groupBy(byMagnitude(before), (item) => item.key);
  const hits: T[] = [];
  for (const [key, group] of Map.groupBy(byMagnitude(after), (item) => item.key)) {
    const baseline = previous.get(key);
    group.forEach((finding, index) => {
      if (finding.amount > (baseline?.[index]?.amount ?? 0)) {
        hits.push(finding);
      }
    });
  }
  return hits;
}

export function lineCounts(lines: readonly string[]) {
  const totals = [0];
  for (const line of lines) {
    totals.push(totals[totals.length - 1] + Number(Boolean(line.trim())));
  }
  return totals;
}

interface LintMessage {
  ruleId: string | null;
  fatal?: boolean;
  message: string;
  line: number;
  column: number;
}

interface LintOptions {
  scope?: (line: number, column: number) => string;
  complexityLimit?: number;
}

export function lintMeasurements(
  path: string,
  messages: readonly LintMessage[],
  options: LintOptions = {},
) {
  return messages.map(({ line, column, message, ruleId, fatal }) => {
    if (fatal || !ruleId) {
      throw new Error(`${path}:${line}: ${message}`);
    }
    const match =
      ruleId === "complexity" ? /^(.*) has a complexity of (\d+)\./.exec(message) : null;
    const prefix = options.scope ? options.scope(line, column) + ":" : "";
    const key = ruleId + ":" + prefix + (match?.[1] ?? message);
    const amount = match ? Number(match[2]) - (options.complexityLimit ?? 0) : 1;
    return { path, key, line, message, amount };
  });
}
