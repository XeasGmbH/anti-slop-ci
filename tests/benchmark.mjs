import { fixture } from "./fixture.mjs";
import assert from "node:assert/strict";

const repo = fixture();
const count = Number(process.env.BENCH_FILES ?? 1000);

function measure(stage, ...flags) {
  const start = performance.now();
  const result = repo.check(...flags);
  const duration = Math.round(performance.now() - start);
  console.log(`${stage}: ${duration} ms, ${result.scanned} checked, ${result.errors} errors`);
  return result;
}

try {
  for (let index = 0; index < count; index++) {
    repo.put(
      `src/item-${index}.ts`,
      `export function total${index}(items: number[]) {
  let total = ${index};
  for (const value of items) {
    if (Number.isFinite(value)) {
      total += value;
    }
  }
  return total;
}
`,
    );
  }
  repo.commit();
  assert.equal(measure("Full scan").errors, 0);
  repo.put("src/item-0.ts", "export const value = 42;\n");
  assert.equal(measure("Small diff", "--base", "HEAD").errors, 0);
  repo.put(
    "src/copy.ts",
    `export function copy(items: number[]) {
    let total = ${count - 1};
    for (const value of items) {
      if (Number.isFinite(value)) { total += value; }
    }
    return total;
  }`,
  );
  assert.equal(measure("Diff with cross-file copy", "--base", "HEAD").errors, 1);
} finally {
  repo.close();
}
