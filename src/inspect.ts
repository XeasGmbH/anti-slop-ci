import { lineCounts } from "./metrics.ts";
import type { TSESTree as AST } from "@typescript-eslint/types";
import { parse as json, type ParseError } from "jsonc-parser";
import { parse, type Parsed } from "./tree.ts";
import type { Settings } from "./config.ts";
import { isTest } from "./lint.ts";
import { Report } from "./findings.ts";
import { uiText, type UiText } from "./ui.ts";
import { isFunction, nameOf, scopeOf, type Fn } from "./parse.ts";
import { fingerprint, type Implementation } from "./reuse.ts";

const operations = new Set([
  "ArrayExpression",
  "CallExpression",
  "ConditionalExpression",
  "LogicalExpression",
  "NewExpression",
  "ObjectExpression",
  "SpreadElement",
  "BinaryExpression",
]);

function checkDepth(node: AST.Node, report: Report) {
  if (!operations.has(node.type)) {
    return;
  }
  const at = node.loc.start;
  let depth = 1;
  let ancestor = node.parent;
  while (ancestor && ancestor.loc.start.line === at.line && operations.has(ancestor.type)) {
    depth++;
    ancestor = ancestor.parent;
  }
  const max = report.settings.limits["max-expression-depth"];
  if (depth > max) {
    report.add(
      "max-expression-depth",
      at,
      `Split ${depth} nested operations into named steps (limit ${max}).`,
      scopeOf(node),
      depth,
    );
  }
}

function focusKey(member: AST.MemberExpression) {
  const key = member.property;
  if (key.type === "Identifier" && !member.computed) {
    return key.name;
  }
  return key.type === "Literal" ? key.value : undefined;
}

function isFocused(node: AST.CallExpression) {
  let target = node.callee;
  let focused = false;
  while (target.type === "MemberExpression") {
    focused ||= focusKey(target) === "only";
    target = target.object;
  }
  return (
    focused &&
    target.type === "Identifier" &&
    ["it", "test", "describe", "suite", "context"].includes(target.name)
  );
}

function checkSyntax(node: AST.Node, report: Report) {
  const at = node.loc.start;
  if (node.type === "CallExpression" && isFocused(node)) {
    report.add("no-only", at, "Remove .only so the full test suite runs.", scopeOf(node));
  }
  if (node.type === "Literal" && "regex" in node) {
    const size = node.regex.pattern.length;
    const max = report.settings.limits["max-regex-length"];
    if (size > max) {
      report.add(
        "max-regex-length",
        at,
        `Simplify this regular expression (${size} characters, limit ${max}).`,
        scopeOf(node),
        size,
      );
    }
  }
  checkDepth(node, report);
}

function components(nodes: AST.Node[]) {
  const found = new Set<Fn>();
  for (const node of nodes) {
    if (node.type !== "JSXElement" && node.type !== "JSXFragment") {
      continue;
    }
    for (let parent: AST.Node | undefined = node.parent; parent; parent = parent.parent) {
      if (isFunction(parent) && /^[A-Z]/.test(nameOf(parent) ?? "")) {
        found.add(parent);
        break;
      }
    }
  }
  return found;
}

function helper(fn: Fn, parsed: Parsed, views: Set<Fn>, report: Report) {
  const name = nameOf(fn);
  if (!name || views.has(fn) || /^(handle|on)[A-Z]/.test(name)) {
    return;
  }
  const statement = fn.parent.type === "VariableDeclarator" ? fn.parent.parent : fn;
  const block = statement.parent;
  if (block.type !== "BlockStatement" || !isFunction(block.parent) || !views.has(block.parent)) {
    return;
  }
  const scope = parsed.scopeManager.acquire(fn, true);
  const [start, end] = block.parent.range;
  const captures = scope?.through.some((ref) => {
    const range = ref.resolved?.scope.block.range;
    return range && range[0] >= start && range[1] <= end;
  });
  if (scope && !captures) {
    report.add(
      "no-inline-helper",
      fn.loc.start,
      `Move ${name} outside the component. It captures no component state.`,
      scopeOf(fn),
    );
  }
}

function measureFunction(fn: Fn, view: boolean, lines: number[], report: Report) {
  const rule = view ? "max-component-lines" : "max-function-lines";
  const limit = report.settings.limits[rule];
  const { start, end } = fn.loc;
  const count = lines[end.line] - lines[start.line - 1];
  if (count > limit) {
    report.add(
      rule,
      start,
      `${nameOf(fn) ?? "Function"} has ${count} non-empty lines (limit ${limit}). Extract a smaller function.`,
      scopeOf(fn),
      count,
    );
  }
}

function sizes(source: string, report: Report) {
  const lines = lineCounts(source.split(/\r\n?|\n|\u2028|\u2029/));
  const count = lines[lines.length - 1];
  const max = report.settings.limits["max-file-lines"];
  if (count > max) {
    report.add(
      "max-file-lines",
      { line: 1, column: 0 },
      `File has ${count} non-empty lines (limit ${max}). Split it by responsibility.`,
      "",
      count,
    );
  }
  return lines;
}

function checkConfig(source: string, report: Report) {
  const errors: ParseError[] = [];
  const config = json(source, errors, { allowTrailingComma: true });
  if (errors.length || !config || typeof config !== "object") {
    throw new Error(`${report.path}: Invalid TypeScript configuration.`);
  }
  const strict = config.compilerOptions?.strict;
  if (strict === false || (strict !== true && !config.extends && !config.references)) {
    report.add("strict-typescript", { line: 1, column: 0 }, "Enable compilerOptions.strict.");
  }
}

function fingerprintsEnabled(settings: Settings) {
  return (
    settings.levels["duplicate-function"] !== "off" || settings.levels["similar-function"] !== "off"
  );
}

function checkComments(parsed: Parsed, source: string, report: Report) {
  for (const comment of parsed.comments) {
    if (source.startsWith("#!") && comment.start === 0) {
      continue;
    }
    report.add(
      "no-comments",
      parsed.position(comment.start),
      "Remove this comment or express its intent in code.",
      comment.value,
    );
  }
}

export function inspect(path: string, source: string, settings: Settings) {
  const report = new Report(path, settings);
  const implementations: Implementation[] = [];
  const scopes: Scope[] = [];
  const result = { report, implementations, scopes, ui: undefined as UiText | undefined };
  if (path.endsWith(".json")) {
    checkConfig(source, report);
    return result;
  }
  if (/\.(vue|svelte|astro)$/.test(path)) {
    return result;
  }
  const production = !isTest(path);
  const parsed = parse(path, source);
  if (settings.levels["no-stale-ui-assertion"] !== "off") {
    result.ui = uiText(parsed.nodes, !production);
  }
  checkComments(parsed, source, report);
  const lines = production ? sizes(source, report) : [];
  const views = components(parsed.nodes);
  for (const node of parsed.nodes) {
    checkSyntax(node, report);
    if (isFunction(node)) {
      scopes.push({ ...node.loc, name: scopeOf(node) });
    }
    if (production && isFunction(node)) {
      measureFunction(node, views.has(node), lines, report);
      helper(node, parsed, views, report);
      const item = fingerprintsEnabled(settings) ? fingerprint(parsed, node, path) : undefined;
      if (item) {
        implementations.push(item);
      }
    }
  }
  return result;
}

export type Scope = AST.SourceLocation & { name: string };
