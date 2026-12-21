import test from "node:test";
import assert from "node:assert/strict";
import { configure } from "../dist/config.js";
import { inspect } from "../dist/inspect.js";

function rules(source, path = "lib.ts", overrides = {}) {
  const settings = configure({ rules: overrides }, "strict");
  return inspect(path, source, settings).report.entries.map((entry) => entry.rule);
}

test("non-empty lines, JSX component exception and test files", () => {
  const code = 'function Page(){\n\n  const title = "hello";\n return <p>{title}</p>;\n}';
  const limits = { "max-function-lines": 3, "max-component-lines": 4, "max-file-lines": 4 };
  assert.deepEqual(rules(code, "app.tsx", limits), []);
  assert.deepEqual(rules(code.replace("Page", "render"), "app.tsx", limits), [
    "max-function-lines",
  ]);
  const longer = code.replace("return", "const count = 1;\n return");
  assert.deepEqual(rules(longer, "app.tsx", limits), ["max-file-lines", "max-component-lines"]);
  assert.deepEqual(rules(longer, "app.test.tsx", limits), []);
});

test("independent helper and captured component state", () => {
  const code =
    "function Page({state}) { function helper(x){return x + 1;} return <div>{helper(1)}</div>; }";
  assert.deepEqual(rules(code, "app.tsx"), ["no-inline-helper"]);
  assert.deepEqual(rules(code.replace("x + 1", "x + state"), "app.tsx"), []);
});

test("regular expressions, deep expressions, focused tests and comments are parsed structurally", () => {
  assert.deepEqual(rules('const x = "it.only() // text";'), []);
  assert.deepEqual(rules('it.only.each(rows)("case", run);'), ["no-only"]);
  assert.deepEqual(rules('it.only("case", run);'), ["no-only"]);
  assert.deepEqual(rules('describe["only"]("case", run);'), ["no-only"]);
  assert.deepEqual(rules("// note\nlet x = /short/;"), ["no-comments"]);
  assert.deepEqual(rules(`const r = /${"x".repeat(65)}/;`), ["max-regex-length"]);
  assert.deepEqual(rules("a(b(c(d(e(f(g()))))));"), ["max-expression-depth"]);
  assert.deepEqual(rules("a(b(c(d(e(f())))));"), []);
});

test("TypeScript config supports JSONC, inherited settings and explicit opt-outs", () => {
  assert.deepEqual(rules('{"compilerOptions":{}}', "tsconfig.json"), ["strict-typescript"]);
  assert.deepEqual(rules('{"extends":"./base.json"}', "tsconfig.json"), []);
  assert.deepEqual(rules('{"compilerOptions":{"strict":true,}}', "tsconfig.json"), []);
  assert.deepEqual(rules('{"extends":"x","compilerOptions":{"strict":false}}', "tsconfig.json"), [
    "strict-typescript",
  ]);
  assert.throws(() => rules("{", "tsconfig.json"));
});

test("invalid presets, rules and limits cannot silently weaken CI", () => {
  for (const config of [
    { preset: "weak" },
    { ignore: 1 },
    { rules: { "max-file-lines": 0 } },
    { unknown: true },
  ]) {
    assert.throws(() => configure(config));
  }
});
