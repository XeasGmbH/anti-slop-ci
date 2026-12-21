#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { readSettings } from "./config.ts";
import { scan } from "./scan.ts";
import type { Finding } from "./findings.ts";

const help = `Usage: anti-slop-ci [options]

Check JavaScript and TypeScript in the current directory.
Without --base, the scanner reports existing problems too.

Examples (run from your Git repository root)
  npx anti-slop-ci --base HEAD         Check uncommitted changes
  npx anti-slop-ci --base origin/main  Check your branch and local edits
  npx anti-slop-ci                     Check the whole project

Options
  --base <ref>       Report new or worse findings since the branches split
  --preset <name>    standard (default) or strict
  --format <format>  text (default), json or github
  --format-check     Check formatting with Oxfmt defaults
  --list-rules       List effective rules, levels and limits
  --version          Print the version
  --help             Show this help

Exit codes: 0 passed, 1 blocking findings, 2 scan could not finish`;

function escapeData(value: string) {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

function annotation(item: Finding) {
  const path = escapeData(item.path).replaceAll(":", "%3A").replaceAll(",", "%2C");
  const type = item.severity === "error" ? "error" : "warning";
  const at = `file=${path},line=${item.line},col=${item.column},title=${item.rule}`;
  return `::${type} ${at}::${escapeData(item.message)}`;
}

function textLine(item: Finding) {
  const location = `${item.path}:${item.line}:${item.column}`;
  return `${item.severity}  ${location}  ${item.rule}\n  ${item.message}`;
}

function output(result: Awaited<ReturnType<typeof scan>>, format: string) {
  if (format === "json") {
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  console.log("Anti-Slop CI");
  for (const finding of result.findings) {
    console.log(format === "github" ? annotation(finding) : textLine(finding));
  }
  const { scanned, errors, warnings, ignored } = result;
  console.log(
    `${scanned} files checked, ${errors} errors, ${warnings} warnings, ${ignored} existing findings ignored.`,
  );
}

async function main() {
  const { values } = parseArgs({
    options: {
      base: { type: "string" },
      preset: { type: "string" },
      format: { type: "string", default: "text" },
      "format-check": { type: "boolean" },
      "list-rules": { type: "boolean" },
      version: { type: "boolean" },
      help: { type: "boolean" },
    },
  });
  if (values.help) {
    console.log(help);
    return;
  }
  if (values.version) {
    console.log(
      JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version,
    );
    return;
  }
  if (!["text", "json", "github"].includes(values.format) || values.base === "") {
    throw new Error(help);
  }
  const settings = readSettings(values.preset);
  if (values["format-check"]) {
    settings.levels.format = "error";
  }
  if (values["list-rules"]) {
    console.log(
      JSON.stringify(settings, ["levels", "limits", ...Object.keys(settings.levels).sort()], 2),
    );
    return;
  }
  const result = await scan(settings, values.base);
  output(result, values.format);
  process.exitCode = result.errors ? 1 : 0;
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Anti-Slop CI: ${escapeData(message)}`);
  process.exitCode = 2;
}
