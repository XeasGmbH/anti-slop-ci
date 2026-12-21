import type { TSESTree as AST } from "@typescript-eslint/types";
import { analyze } from "@typescript-eslint/scope-manager";
import { parseSync, visitorKeys, rawTransferSupported } from "oxc-parser";

const options = {
  astType: "ts" as const,
  range: true,
  preserveParens: false,
  rawTransfer: rawTransferSupported(),
};

function locator(source: string) {
  const starts = [0];
  for (const match of source.matchAll(/\r\n?|\n|\u2028|\u2029/g)) {
    starts.push(match.index + match[0].length);
  }
  return (offset: number) => {
    let lower = 0;
    let upper = starts.length;
    while (lower + 1 < upper) {
      const mid = (lower + upper) >>> 1;
      if (starts[mid] <= offset) {
        lower = mid;
      } else {
        upper = mid;
      }
    }
    return { line: lower + 1, column: offset - starts[lower] };
  };
}

function children(node: AST.Node) {
  const fields = node as unknown as Record<string, AST.Node | AST.Node[] | null>;
  const items: AST.Node[] = [];
  for (const key of visitorKeys[node.type] ?? []) {
    const value = fields[key];
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item) {
          items.push(item);
        }
      }
    } else if (value) {
      items.push(value);
    }
  }
  return items;
}

export function parse(path: string, source: string) {
  const result = parseSync(path, source, options);
  const position = locator(source);
  const error = result.errors[0];
  if (error) {
    const at = position(error.labels[0]?.start ?? 0);
    throw new Error(`${path}:${at.line}:${at.column + 1} ${error.message}`);
  }
  const ast = result.program as unknown as AST.Program;
  const nodes: AST.Node[] = [];
  function visit(node: AST.Node) {
    nodes.push(node);
    node.loc = { start: position(node.range[0]), end: position(node.range[1]) };
    for (const child of children(node)) {
      child.parent = node;
      visit(child);
    }
  }
  visit(ast);
  let manager: ReturnType<typeof analyze> | undefined;
  return {
    nodes,
    comments: result.comments,
    position,
    get scopeManager() {
      manager ??= analyze(ast, {
        lib: [],
        sourceType: ast.sourceType,
        childVisitorKeys: visitorKeys,
      });
      return manager;
    },
  };
}

export type Parsed = ReturnType<typeof parse>;
