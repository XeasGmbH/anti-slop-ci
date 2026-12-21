import { createHash } from "node:crypto";
import type { Parsed } from "./tree.ts";
import type { Settings } from "./config.ts";
import { Report, type Location, type Measurement } from "./findings.ts";
import { nameOf, type Fn } from "./parse.ts";

export interface Implementation {
  path: string;
  at: Location;
  name: string;
  exact: string;
  normalized: string;
  anchor: string;
}

function bindings(parsed: Parsed, fn: Fn) {
  const values = new Map<number, number>();
  const root = parsed.scopeManager.acquire(fn, true);
  let next = 0;
  function collect(scope: NonNullable<typeof root>) {
    for (const binding of scope.variables) {
      next++;
      for (const id of binding.identifiers) {
        values.set(id.range[0], next);
      }
      for (const ref of binding.references) {
        const id = ref.identifier;
        if (id.parent.type !== "Property" || !id.parent.shorthand) {
          values.set(id.range[0], next);
        }
      }
    }
    scope.childScopes.forEach(collect);
  }
  if (root) {
    collect(root);
  }
  return values;
}

const metadata = new Set(["range", "start", "end", "loc", "parent"]);

function hash(fn: Fn, locals?: Map<number, number>) {
  let count = 0;
  let anchor = "";
  const result = JSON.stringify(fn.body, function (key, value: unknown) {
    if (metadata.has(key)) {
      return undefined;
    }
    if (
      key === "raw" &&
      typeof value === "string" &&
      value.length > anchor.length &&
      this.type === "Literal"
    ) {
      anchor = value;
    }
    if (key === "type") {
      count++;
    }
    if (locals && key === "name" && this.type === "Identifier") {
      return locals.get(this.range[0]) ?? value;
    }
    return typeof value === "bigint" ? String(value) : value;
  });
  return { count, anchor, digest: createHash("sha256").update(result).digest("hex") };
}

export function fingerprint(parsed: Parsed, fn: Fn, path: string): Implementation | undefined {
  const parent = fn.parent;
  const owner = parent.type === "VariableDeclarator" ? parent.parent : fn;
  if (
    !["Program", "ExportNamedDeclaration", "ExportDefaultDeclaration"].includes(owner.parent.type)
  ) {
    return;
  }
  const exact = hash(fn);
  if (exact.count < 12) {
    return;
  }
  const locals = bindings(parsed, fn);
  return {
    path,
    at: fn.loc.start,
    name: nameOf(fn) ?? "default export",
    exact: exact.digest,
    anchor: exact.anchor,
    normalized: hash(fn, locals).digest,
  };
}

function newCopies(before: Implementation[], after: Implementation[]) {
  const counts = Map.groupBy(before, (item) => JSON.stringify([item.path, item.name]));
  const additions = after.filter(
    (item) => !counts.get(JSON.stringify([item.path, item.name]))?.pop(),
  );
  return additions.slice(-(after.length - Math.max(1, before.length)));
}

export function duplicates(before: Implementation[], after: Implementation[], settings: Settings) {
  const findings: Measurement[] = [];
  const seen = new Set<Implementation>();
  for (const kind of ["exact", "normalized"] as const) {
    const previous = Map.groupBy(before, (fn) => fn[kind]);
    const current = Map.groupBy(after, (fn) => fn[kind]);
    const rule = kind === "exact" ? "duplicate-function" : "similar-function";
    for (const [key, group] of current) {
      const old = previous.get(key) ?? [];
      if (group.length <= Math.max(1, old.length)) {
        continue;
      }
      for (const copy of newCopies(old, group)) {
        const peer = group.find((other) => other !== copy);
        if (!peer || seen.has(copy) || (kind === "normalized" && peer.exact === copy.exact)) {
          continue;
        }
        const report = new Report(copy.path, settings);
        const location = `${peer.path}:${peer.at.line} (${peer.name})`;
        report.add(
          rule,
          copy.at,
          `${copy.name} matches ${location}. Reuse the existing implementation.`,
        );
        findings.push(...report.entries);
        seen.add(copy);
      }
    }
  }
  return findings;
}
