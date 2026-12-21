import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fixture } from "./fixture.mjs";

function setup(t) {
  const repo = fixture();
  t.after(repo.close);
  return repo;
}

test("standard, strict, overrides, ignore patterns and read-only formatting", (t) => {
  const { put, check, cwd } = setup(t);
  const source = "// rationale\nexport const value=1\n";
  put("feature.ts", source);
  put("generated/broken.ts", "var = !!!");
  put(".anti-slop.json", JSON.stringify({ ignore: ["generated/**"] }));
  assert.equal(check().errors, 0);
  assert.deepEqual(
    check("--preset", "strict").findings.map((f) => f.rule),
    ["no-comments"],
  );
  assert.deepEqual(
    check("--format-check").findings.map((f) => f.rule),
    ["format"],
  );
  assert.equal(readFileSync(join(cwd, "feature.ts"), "utf8"), source);
  put(
    ".anti-slop.json",
    JSON.stringify({ ignore: ["generated/**"], rules: { "no-comments": "warn" } }),
  );
  assert.equal(check("--preset", "strict").warnings, 1);
});

test("Git compares the merge base, tracks renames and accepts improvements", (t) => {
  const { put, git, commit, check } = setup(t);
  put(".anti-slop.json", '{"rules":{"max-file-lines":2}}');
  const code = "export const a = 1;\nexport const b = 2;\nexport const c = 3;\n";
  put("old.ts", code + "export const d = 4;\n");
  commit();
  git("switch", "-qc", "feature");
  git("mv", "old.ts", "renamed file.ts");
  commit();
  git("switch", "-q", "main");
  put("old.ts", "export const a = 1;");
  commit();
  git("switch", "-q", "feature");
  const run = () => check("--base", "main");
  assert.equal(run().ignored, 1);
  put("renamed file.ts", code);
  assert.equal(run().errors, 0);
  put("renamed file.ts", code + "export const d = 4;\nexport const e = 5;");
  assert.equal(run().errors, 1);
  git("rm", "-qf", "renamed file.ts");
  assert.equal(run().scanned, 0);
});

test("new copies point to unchanged implementations and existing copies are tolerated", (t) => {
  const { put, commit, check } = setup(t);
  const body = "(x: number) { const result = x + 1; return result * 2 + x; }";
  put("base.ts", "export function original" + body);
  commit();
  put("added.ts", "export function copy" + body);
  const delta = () => check("--base", "HEAD");
  const copy = delta().findings[0];
  assert.equal(copy.rule, "duplicate-function");
  assert.equal(copy.path, "added.ts");
  assert.match(copy.message, /base\.ts:1/);
  commit();
  put("added.ts", "\nexport function copy" + body);
  assert.equal(delta().errors, 0);
  put("added.ts", "export function copy" + body.replaceAll("result", "sum"));
  assert.equal(delta().warnings, 0);
  put(
    "extra.ts",
    "export function another" + body.replaceAll("result", "sum").replaceAll("x", "z"),
  );
  assert.equal(delta().findings[0].rule, "similar-function");
  assert.equal(check("--base", "HEAD", "--preset", "strict").errors, 1);
});

test("baseline issues cannot mask new violations in a different function", (t) => {
  const { put, commit, check } = setup(t);
  put("file.ts", "export function a(n:any){return n;}");
  commit();
  put("file.ts", "export function b(n:any){return n;}");
  assert.equal(check("--base", "HEAD").errors, 1);
});

test("GitHub annotations escape filenames and messages", (t) => {
  const { put, invoke } = setup(t);
  put("with,percent%.js", "debugger;");
  const result = invoke("--format", "github");
  assert.equal(result.status, 1);
  assert.ok(
    result.stdout.includes("::error file=with%2Cpercent%25.js,line=1,col=1,title=no-debugger::"),
  );
});

test("invalid inputs are operational failures", (t) => {
  const { put, invoke } = setup(t);
  put("invalid.ts", "function bad(");
  assert.match(invoke().stderr, /invalid.ts/);
  assert.equal(invoke("--base", "does-not-exist").status, 2);
  assert.equal(invoke("--format", "xml").status, 2);
  put(".anti-slop.json", '{"rules":{"made-up":"error"}}');
  assert.equal(invoke().status, 2);
});

test("framework scripts and module extensions use the same general checks", (t) => {
  const { put, check } = setup(t);
  const source = "export const label: any = 1;";
  put("App.vue", `<script lang="ts">\n${source}\n</script>`);
  put("App.svelte", `<script lang="ts">\n${source}\n</script>`);
  put("Page.astro", `---\n${source}\n---\n`);
  for (const ext of ["ts", "mts", "cts", "tsx"]) {
    put("file." + ext, source);
  }
  for (const ext of ["js", "mjs", "cjs", "jsx"]) {
    put("file." + ext, "debugger;");
  }
  const { findings } = check();
  assert.equal(findings.filter((f) => f.rule === "no-explicit-any").length, 7);
  assert.equal(findings.filter((f) => f.rule === "no-debugger").length, 4);
});

test("complexity changes are numeric and the worktree is checked against Git", (t) => {
  const { put, commit, check } = setup(t);
  put(".anti-slop.json", '{"rules":{"max-complexity":1}}');
  const code = "export function pick(a, b) { if (a) { return b; } return a; }";
  put("choose.ts", code);
  commit();
  put("choose.ts", "\n" + code);
  assert.equal(check("--base", "HEAD").errors, 0);
  put("choose.ts", code.replace("if (a)", "if (a && b)"));
  assert.deepEqual(
    check("--base", "HEAD").findings.map((item) => item.rule),
    ["max-complexity"],
  );
});

test("the scanner ignores project tooling and respects rule overrides", (t) => {
  const { put, check } = setup(t);
  put("oxlint.config.ts", 'throw new Error("never execute this file");');
  put(".anti-slop.json", '{"rules":{"no-var":"off"},"ignore":["oxlint.config.ts"]}');
  put("source.ts", "export var x = 1;");
  assert.equal(check().errors, 0);
});
