import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Settings, Rule } from "./config.ts";
import type { inspect, Scope } from "./inspect.ts";
import { lintDefaults } from "./rules.ts";

type Analysis = ReturnType<typeof inspect>;
type Span = { line: number; column: number };
interface Diagnostic {
  code?: string;
  filename: string;
  message: string;
  labels: { span: Span }[];
}

const binary = fileURLToPath(new URL("./bin/oxlint", import.meta.resolve("oxlint/package.json")));

function config(settings: Settings) {
  const rules = Object.fromEntries(
    Object.keys(lintDefaults).map((key) => [key, settings.levels[key as Rule]]),
  );
  return {
    plugins: ["typescript", "oxc", "unicorn", "promise", "vue", "vitest"],
    categories: { correctness: "off" },
    options: { respectEslintDisableDirectives: false },
    rules: {
      ...rules,
      complexity: ["error", settings.limits["max-complexity"]],
      "max-params": ["warn", 5],
      "max-depth": ["warn", 4],
      "no-unused-vars": [
        "error",
        { args: "all", argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "typescript/no-explicit-any": "error",
    },
  };
}

function ruleName(code?: string) {
  const match = code?.match(/^([\w-]+)\(([\w-]+)\)$/);
  if (!match) {
    return;
  }
  const [, plugin, name] = match;
  if (name === "complexity") {
    return "max-complexity";
  }
  if (name === "no-explicit-any") {
    return name;
  }
  const key = plugin === "eslint" ? name : `${plugin}/${name}`;
  return Object.hasOwn(lintDefaults, key) ? (key as Rule) : undefined;
}

function contains(scope: Scope, at: Span) {
  const { start, end } = scope;
  return (
    (start.line < at.line || (start.line === at.line && start.column < at.column)) &&
    (end.line > at.line || (end.line === at.line && end.column >= at.column))
  );
}

function collect(diagnostic: Diagnostic, file: Analysis) {
  const { message, code, labels } = diagnostic;
  const { report, scopes } = file;
  const rule = ruleName(code);
  const point = labels[0]?.span ?? { line: 1, column: 1 };
  if (!rule) {
    throw new Error(`${report.path}:${point.line} ${code ?? "Syntax error"}: ${message}`);
  }
  if (rule === "max-complexity" && isTest(report.path)) {
    return;
  }
  const owner = scopes.findLast((scope) => contains(scope, point))?.name ?? "";
  const count = message.match(/complexity of (\d+)/);
  const key = rule === "max-complexity" ? owner : JSON.stringify([owner, message]);
  report.add(
    rule,
    { line: point.line, column: point.column - 1 },
    message,
    key,
    count ? Number(count[1]) : 1,
  );
}

function run(directory: string, files: Map<string, Analysis>) {
  const args = [
    binary,
    "-c",
    "rules.json",
    "--no-ignore",
    "--disable-nested-config",
    "-f",
    "json",
    ".",
  ];
  const result = spawnSync(process.execPath, args, {
    cwd: directory,
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  });
  if (result.error || !result.stdout.trim().startsWith("{")) {
    throw result.error ?? new Error(`Oxlint failed: ${result.stderr || result.stdout}`);
  }
  const output: { diagnostics: Diagnostic[]; number_of_files: number } = JSON.parse(result.stdout);
  if (output.number_of_files !== files.size || ![0, 1].includes(result.status ?? -1)) {
    throw new Error(
      `Oxlint checked ${output.number_of_files} of ${files.size} files. ${result.stderr}`,
    );
  }
  for (const diagnostic of output.diagnostics) {
    const file = files.get(diagnostic.filename);
    if (!file) {
      throw new Error(`Unexpected diagnostic: ${diagnostic.message}`);
    }
    collect(diagnostic, file);
  }
}

export function isTest(path: string) {
  return /(^|\/)(__tests__|tests?|fixtures|e2e)\/|\.(test|spec)\./.test(path);
}

export class Batch {
  private readonly files = new Map<string, Analysis>();
  private readonly directory = mkdtempSync(join(tmpdir(), "anti-slop-"));

  add(file: Analysis, source: string) {
    const { path } = file.report;
    if (!path.endsWith(".json")) {
      const suffix = isTest(path) ? ".test" : "";
      const name = `input-${this.files.size}${suffix}${extname(path)}`;
      this.files.set(name, file);
      writeFileSync(join(this.directory, name), source);
    }
  }

  lint(settings: Settings) {
    if (this.files.size) {
      writeFileSync(join(this.directory, "rules.json"), JSON.stringify(config(settings)));
      run(this.directory, this.files);
    }
  }

  close() {
    rmSync(this.directory, { recursive: true, force: true });
  }
}
