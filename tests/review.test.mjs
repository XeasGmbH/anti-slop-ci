import test from "node:test";
import assert from "node:assert/strict";
import {
  findDuplicateGroups,
  findNewDuplicateGroups,
  findRegressions,
  lineCounts,
  lintMeasurements,
  parseChangedPaths,
  reviewChanges,
} from "../dist/review.js";
import { fixture } from "./fixture.mjs";

function project(t) {
  const repo = fixture();
  const cwd = process.cwd();
  process.chdir(repo.cwd);
  t.after(() => {
    process.chdir(cwd);
    repo.close();
  });
  return repo;
}

function inspect(path, source, { duplicatesOnly }) {
  const key = source.trim();
  return {
    findings: duplicatesOnly ? [] : [{ path, key: "size", amount: key.length }],
    implementations: [{ path, key }],
  };
}

const options = { base: "HEAD^", include: (path) => path.endsWith(".txt"), inspect };

test("only committed growth counts and renamed files retain their baseline", (t) => {
  const { put, git, commit } = project(t);
  put("old file.txt", "same text");
  put("short.txt", "a");
  put("removed.txt", "deleted");
  commit();
  git("mv", "old file.txt", "new file.txt");
  git("rm", "removed.txt");
  put("short.txt", "long");
  put("elsewhere.js", "omitted");
  commit();
  put("short.txt", "x");
  put("untracked.txt", "ignored");
  const result = reviewChanges(options);
  assert.deepEqual(result.findings, [{ path: "short.txt", key: "size", amount: 4 }]);
  assert.deepEqual(result.changedPaths, new Set(["short.txt", "new file.txt"]));
  assert.equal(result.changedCount, 4);
  assert.throws(() => reviewChanges({ ...options, base: "missing-ref" }));
});

test("copies include unchanged committed files without treating a move as growth", (t) => {
  const { put, commit, git } = project(t);
  put("source.txt", "unique");
  put("other.txt", "another");
  commit();
  put("copy.txt", "unique");
  git("mv", "other.txt", "moved.txt");
  commit();
  put("source.txt", "edited locally");
  const result = reviewChanges({ ...options, includeUnchanged: options.include });
  assert.deepEqual(result.duplicates, [
    [
      { path: "copy.txt", key: "unique" },
      { path: "source.txt", key: "unique" },
    ],
  ]);
  assert.equal(reviewChanges(options).duplicates.length, 0);
});

test("a removed source offsets a new implementation in a different file", (t) => {
  const { put, git, commit } = project(t);
  put("remove.txt", "bar");
  put("stable.txt", "bar");
  put("target.txt", "foo");
  commit();
  git("rm", "remove.txt");
  put("target.txt", "bar");
  commit();
  assert.deepEqual(reviewChanges({ ...options, includeUnchanged: options.include }).duplicates, []);
});

test("metric and copy comparisons keep inputs intact", () => {
  const metric = (amount) => ({ key: "one", amount });
  const previous = [metric(3), metric(7)];
  const current = [metric(4), metric(6)];
  assert.deepEqual(findRegressions(previous, current), [metric(4)]);
  assert.deepEqual(findDuplicateGroups(previous), [previous]);
  assert.deepEqual(findNewDuplicateGroups(previous, current), []);
  assert.deepEqual(previous, [metric(3), metric(7)]);
  assert.deepEqual(current, [metric(4), metric(6)]);
});

test("NUL paths, nonempty lines and scoped lint measurements", () => {
  assert.throws(() => parseChangedPaths("R100\0file\0"));
  assert.throws(() => parseChangedPaths("M\0path"));
  assert.deepEqual(parseChangedPaths("A\0a\nb\0"), [{ before: undefined, after: "a\nb" }]);
  assert.deepEqual(lineCounts(["one", "", "  ", "two"]), [0, 1, 1, 1, 2]);
  const problem = {
    ruleId: "complexity",
    message: "Function has a complexity of 15.",
    line: 4,
    column: 1,
  };
  const [entry] = lintMeasurements("a.ts", [problem], {
    scope: (line) => String(line),
    complexityLimit: 12,
  });
  assert.equal(entry.amount, 3);
  assert.equal(entry.key, "complexity:4:Function");
  assert.throws(() => lintMeasurements("a.ts", [{ ...problem, fatal: true }]), /a.ts:4/);
});
