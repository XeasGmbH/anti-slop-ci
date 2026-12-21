import type { TSESTree as AST } from "@typescript-eslint/types";

export type Fn = AST.FunctionDeclaration | AST.FunctionExpression | AST.ArrowFunctionExpression;

export function isFunction(node: AST.Node): node is Fn {
  return (
    (node.type === "FunctionDeclaration" ||
      node.type === "FunctionExpression" ||
      node.type === "ArrowFunctionExpression") &&
    Boolean(node.body)
  );
}

function label(node: AST.Node): string | undefined {
  if ("id" in node && node.id?.type === "Identifier") {
    return node.id.name;
  }
  if ("key" in node && node.key.type === "Identifier") {
    return node.key.name;
  }
  return undefined;
}

export function nameOf(fn: Fn) {
  return label(fn) ?? label(fn.parent);
}

export function scopeOf(start: AST.Node) {
  const parts: string[] = [];
  for (let node: AST.Node | undefined = start; node; node = node.parent) {
    if (isFunction(node)) {
      parts.push(nameOf(node) ?? "<anonymous>");
    } else if (node.type === "ClassDeclaration" && node.id) {
      parts.push(node.id.name);
    }
  }
  return JSON.stringify(parts.reverse());
}
