import { git, readBlobs, diffPaths } from "./git.ts";
import { existsSync, lstatSync, readdirSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import type { Settings } from "./config.ts";

const excluded = new Set([".git", "node_modules", "dist", "build", "coverage", ".next", "out"]);
const supported = /\.(?:[cm]?[jt]s|jsx|tsx|vue|svelte|astro)$/;
const tsconfig = /(?:^|\/)tsconfig(?:\.[^/]+)?\.json$/;
const generated = /\.(?:d|generated|min)\.[cm]?[jt]sx?$/;

function include(path: string, settings: Settings) {
  return (
    (supported.test(path) || tsconfig.test(path)) &&
    !generated.test(path) &&
    !path.split("/").some((part) => excluded.has(part)) &&
    !settings.ignore.some((pattern) => pattern.match(path))
  );
}

function root() {
  try {
    return git("rev-parse", "--show-toplevel").trimEnd();
  } catch {
    return undefined;
  }
}

function walk(directory = ""): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory || ".", { withFileTypes: true })) {
    const path = directory + entry.name;
    if (entry.isDirectory() && !excluded.has(entry.name)) {
      files.push(...walk(path + "/"));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
}

function regular(path: string) {
  return (
    existsSync(path) && lstatSync(path).isFile() && realpathSync.native(path) === resolve(path)
  );
}

function changesSince(commit: string, settings: Settings) {
  const changes = new Map<string, string | undefined>();
  for (const { before, after } of diffPaths(commit)) {
    const current = after ?? before;
    if (current) {
      changes.set(current, before && include(before, settings) ? before : undefined);
    }
  }
  for (const path of git("ls-files", "-z", "--others", "--exclude-standard").split("\0")) {
    if (path && !changes.has(path)) {
      changes.set(path, undefined);
    }
  }
  return changes;
}

export function listFiles(settings: Settings, base?: string) {
  const top = root();
  if (base && (!top || realpathSync(top) !== process.cwd())) {
    throw new Error("Run --base from the root of a Git repository.");
  }
  const paths = top
    ? git("ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", ".").split("\0")
    : walk();
  const files = new Set(paths.filter((path) => include(path, settings) && regular(path)).sort());
  if (!base) {
    return { files };
  }
  let commit: string;
  try {
    const target = git("rev-parse", "--verify", "--end-of-options", `${base}^{commit}`).trim();
    commit = git("merge-base", target, "HEAD").trim();
  } catch {
    throw new Error(
      `Cannot compare with ${base}. Check the ref and fetch full Git history (fetch-depth: 0).`,
    );
  }
  const changes = changesSince(commit, settings);
  return {
    files,
    changes,
    sources: readBlobs(
      commit,
      [...changes.values()].filter((path) => path !== undefined),
    ),
  };
}
