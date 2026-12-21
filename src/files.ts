import { execFileSync } from "node:child_process";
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

function git(...args: string[]) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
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

function readBase(commit: string, changes: Map<string, string | undefined>) {
  const paths = [...changes.values()].filter((path) => path !== undefined);
  const sources = new Map<string, string>();
  if (paths.length === 0) {
    return sources;
  }
  const input = paths.map((path) => `${commit}:${path}\0`).join("");
  const data = execFileSync("git", ["cat-file", "--batch", "-z"], {
    input,
    maxBuffer: 256 * 1024 * 1024,
  });
  let offset = 0;
  for (const path of paths) {
    const end = data.indexOf(10, offset);
    const [, type, size] = data.toString("utf8", offset, end).split(" ");
    if (type !== "blob" || !Number.isSafeInteger(Number(size))) {
      throw new Error(`Cannot read baseline file ${path}`);
    }
    const start = end + 1;
    sources.set(path, data.toString("utf8", start, start + Number(size)));
    offset = start + Number(size) + 1;
  }
  return sources;
}

function changesSince(commit: string, settings: Settings) {
  const fields = git(
    "diff",
    "--no-ext-diff",
    "--no-textconv",
    "--name-status",
    "-z",
    "--find-renames",
    commit,
    "--",
  ).split("\0");
  const changes = new Map<string, string | undefined>();
  for (let i = 0; i < fields.length - 1;) {
    const status = fields[i++];
    const path = fields[i++];
    const current = status.startsWith("R") ? fields[i++] : path;
    const previous = !["A", "T"].includes(status) && include(path, settings) ? path : undefined;
    changes.set(current, previous);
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
  return { files, changes, sources: readBase(commit, changes) };
}
