import { diffPaths, git, readBlobs } from "./git.ts";
import { regressions, type Metric } from "./findings.ts";

export { parseChangedPaths } from "./git.ts";
export { regressions as findRegressions, type Metric } from "./findings.ts";
export { lineCounts, lintMeasurements } from "./metrics.ts";

interface Fingerprint {
  key: string;
}

export function findDuplicateGroups<T extends Fingerprint>(items: readonly T[]) {
  const groups = Map.groupBy(items, (item) => item.key);
  return [...groups.values()].filter((group) => group.length > 1);
}

export function findNewDuplicateGroups<T extends Fingerprint>(
  before: readonly T[],
  after: readonly T[],
) {
  const counts = Map.groupBy(before, (item) => item.key);
  return findDuplicateGroups(after).filter(
    (group) => group.length > (counts.get(group[0].key)?.length ?? 0),
  );
}

export interface ReviewOptions<T extends Metric, D extends Fingerprint = Fingerprint> {
  base: string;
  include: (path: string) => boolean;
  inspect: (
    path: string,
    source: string,
    options: { duplicatesOnly: boolean },
  ) => { findings: T[]; implementations?: D[] };
  includeUnchanged?: (path: string) => boolean;
}

function readRevision<T extends Metric, D extends Fingerprint>(
  commit: string,
  paths: string[],
  options: ReviewOptions<T, D>,
  duplicatesOnly = false,
) {
  const files = new Map<string, T[]>();
  const implementations: D[] = [];
  for (let offset = 0; offset < paths.length; offset += 128) {
    const sources = readBlobs(commit, paths.slice(offset, offset + 128));
    for (const [path, source] of sources) {
      const report = options.inspect(path, source, { duplicatesOnly });
      files.set(path, report.findings);
      if (report.implementations) {
        implementations.push(...report.implementations);
      }
    }
  }
  return { files, implementations };
}

function contextPaths(head: string, changed: Set<string>, include: (path: string) => boolean) {
  const paths: string[] = [];
  for (const entry of git("ls-tree", "-r", "-z", head).split("\0")) {
    if (entry.startsWith("100")) {
      const path = entry.slice(entry.indexOf("\t") + 1);
      if (!changed.has(path) && include(path)) {
        paths.push(path);
      }
    }
  }
  return paths;
}

function revision(ref: string) {
  return git("rev-parse", "--verify", "--end-of-options", ref + "^{commit}").trim();
}

function selectPaths(changes: ReturnType<typeof diffPaths>, include: (path: string) => boolean) {
  const previousPaths: string[] = [];
  const changedPaths = new Set<string>();
  for (const { before, after } of changes) {
    if (before && include(before)) {
      previousPaths.push(before);
    }
    if (after && include(after)) {
      changedPaths.add(after);
    }
  }
  return { previousPaths, changedPaths };
}

export function reviewChanges<T extends Metric, D extends Fingerprint = Fingerprint>(
  options: ReviewOptions<T, D>,
) {
  if (git("rev-parse", "--show-prefix").trim()) {
    throw new Error("Run reviewChanges from the repository root.");
  }
  const base = revision(options.base);
  const head = revision("HEAD");
  const changes = diffPaths(base, head);
  const { previousPaths, changedPaths } = selectPaths(changes, options.include);
  const previous = readRevision(base, previousPaths, options);
  const current = readRevision(head, [...changedPaths], options);
  const findings: T[] = [];
  for (const { before, after } of changes) {
    if (after && current.files.has(after)) {
      const baseline = before ? previous.files.get(before) : undefined;
      findings.push(...regressions(baseline ?? [], current.files.get(after) ?? []));
    }
  }
  if (options.includeUnchanged && current.implementations.length) {
    const paths = contextPaths(head, changedPaths, options.includeUnchanged);
    const context = readRevision(head, paths, options, true);
    for (const item of context.implementations) {
      previous.implementations.push(item);
      current.implementations.push(item);
    }
  }
  return {
    findings,
    changedPaths,
    changedCount: changes.length,
    duplicates: findNewDuplicateGroups(previous.implementations, current.implementations),
  };
}
