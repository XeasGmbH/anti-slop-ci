import type { TSESTree as AST } from "@typescript-eslint/types";
import type { Location } from "./findings.ts";

export interface UiText {
  references: string;
  checks: { at: Location; label: string }[];
}

function normalize(value: string) {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function text(node: AST.Node) {
  if (node.type === "JSXText") {
    return node.value;
  }
  if (node.type === "TemplateElement") {
    return node.value.cooked;
  }
  if (node.type !== "Literal") {
    return;
  }
  if (typeof node.value === "string") {
    return node.value;
  }
  if ("regex" in node) {
    const pattern = node.regex.pattern.replace(/^\^|\$$/g, "");
    if (!/[\\^$.*+?()[\]{}|]/.test(pattern)) {
      return pattern;
    }
  }
  return undefined;
}

function name(node: AST.Node): string | undefined {
  if (node.type === "Identifier") {
    return node.name;
  }
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  return undefined;
}

function declaration(call: AST.CallExpression) {
  let target: AST.Node = call.callee;
  if (target.type === "CallExpression") {
    target = target.callee;
  } else if (target.type === "TaggedTemplateExpression") {
    target = target.tag;
  } else if (
    target.type === "MemberExpression" &&
    ["each", "skipIf", "runIf"].includes(name(target.property) ?? "")
  ) {
    return false;
  }
  while (target.type === "MemberExpression") {
    target = target.object;
  }
  return (
    target.type === "Identifier" &&
    ["it", "test", "describe", "suite", "context"].includes(target.name)
  );
}

function absence(call: AST.CallExpression) {
  const prop = call.parent;
  if (prop.type !== "MemberExpression") {
    return false;
  }
  const matcher = name(prop.property);
  const parent = prop.parent;
  if (matcher === "not" && parent.type === "MemberExpression") {
    return ["toBeInTheDocument", "toBeVisible"].includes(name(parent.property) ?? "");
  }
  if (parent.type !== "CallExpression") {
    return false;
  }
  const arg = parent.arguments[0];
  const value = arg?.type === "Literal" ? arg.value : undefined;
  if (matcher === "toHaveLength") {
    return value === 0;
  }
  if (["toBe", "toEqual"].includes(matcher ?? "")) {
    return value === null;
  }
  return ["toBeNull", "toBeFalsy"].includes(matcher ?? "");
}

function queryLabel(call: AST.CallExpression) {
  const query = call.arguments[0];
  if (query?.type !== "CallExpression" || !absence(call)) {
    return;
  }
  const fn = query.callee;
  const method = name(fn.type === "MemberExpression" ? fn.property : fn);
  const kind = method?.match(/^query(All)?By(.+)$/)?.[2];
  if (
    !kind ||
    ![
      "Text",
      "LabelText",
      "PlaceholderText",
      "DisplayValue",
      "Role",
      "AltText",
      "Title",
      "TestId",
    ].includes(kind)
  ) {
    return;
  }
  const [value, options] = query.arguments;
  if (kind !== "Role") {
    return value;
  }
  return roleLabel(options);
}

function roleLabel(options?: AST.Node) {
  if (options?.type === "ObjectExpression") {
    for (const prop of options.properties) {
      if (prop.type === "Property" && name(prop.key) === "name") {
        return prop.value;
      }
    }
  }
  return undefined;
}

function staticLabel(value: AST.Node) {
  if (value.type === "TemplateLiteral" && !value.expressions.length) {
    return text(value.quasis[0]);
  }
  return text(value);
}

export function uiText(nodes: AST.Node[], test: boolean): UiText {
  const references = [];
  const checks: UiText["checks"] = [];
  const excluded = new Set<AST.Node | undefined>();
  for (const node of nodes) {
    if (excluded.has(node.parent) || excluded.has(node)) {
      excluded.add(node);
      continue;
    }
    if (test && node.type === "CallExpression") {
      if (name(node.callee) === "expect") {
        const value = queryLabel(node);
        const label = value && staticLabel(value);
        if (label) {
          checks.push({ at: node.loc.start, label });
          excluded.add(value);
        }
      } else if (declaration(node) && node.arguments.length) {
        excluded.add(node.arguments[0]);
      }
    }
    const value = text(node);
    if (value) {
      references.push(normalize(value));
    }
  }
  return { references: references.join("\0"), checks };
}

export function missingLabels(suite: UiText, application: string) {
  return suite.checks.filter(({ label }) => {
    const value = normalize(label);
    return !suite.references.includes(value) && !application.includes(value);
  });
}
