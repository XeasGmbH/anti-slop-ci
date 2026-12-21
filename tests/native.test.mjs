import assert from "node:assert/strict";
import test from "node:test";
import { lintDefaults } from "../dist/rules.js";
import examples from "./cases.json" with { type: "json" };
import { fixture } from "./fixture.mjs";

function filename(rule) {
  const name = rule.replace("/", "-");
  if (rule.startsWith("vue/")) {
    return name + ".vue";
  }
  if (rule.startsWith("vitest/")) {
    return name + ".test.ts";
  }
  if (rule.startsWith("typescript/")) {
    return name + ".ts";
  }
  return name + ".js";
}

test("each configured Oxlint rule catches a real violation", (t) => {
  const repo = fixture();
  t.after(repo.close);
  const rules = Object.keys(lintDefaults);
  assert.deepEqual(Object.keys(examples).sort(), rules.toSorted());
  for (const [rule, snippet] of Object.entries(examples)) {
    repo.put(filename(rule), snippet);
  }
  const { findings } = repo.check();
  const missed = rules.filter(
    (rule) =>
      !findings.some(
        (item) =>
          item.path === filename(rule) &&
          item.rule === rule &&
          item.severity === lintDefaults[rule],
      ),
  );
  assert.deepEqual(missed, []);
});

test("clean code passes every strict lint rule", (t) => {
  const repo = fixture();
  t.after(repo.close);
  repo.put("hello.js", 'export const greet = (name) => "Hi " + name;');
  repo.put("hello.ts", "export function double(n: number) { return n * 2; }");
  repo.put("hello.vue", "<script setup>const count = 1;</script><template>{{ count }}</template>");
  repo.put("hello.test.ts", 'test("simple addition", () => { expect(2 + 3).toBe(5); });');
  assert.deepEqual(repo.check("--preset", "strict").findings, []);
});
