import { execFileSync } from "node:child_process";

export function git(...args: string[]) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
    stdio: ["ignore", "pipe", "pipe"],
  });
}

export function readBlobs(commit: string, paths: string[]) {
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

export function parseChangedPaths(output: string) {
  if (output && !output.endsWith("\0")) {
    throw new Error("Expected NUL-terminated Git paths.");
  }
  const fields = output.split("\0");
  const changes: { before?: string; after?: string }[] = [];
  for (let i = 0; i < fields.length - 1;) {
    const status = fields[i++];
    const source = fields[i++];
    const target = status.startsWith("R") ? fields[i++] : source;
    if (!source || !target) {
      throw new Error("Incomplete Git path pair.");
    }
    changes.push({
      before: status === "A" || status === "T" ? undefined : source,
      after: status === "D" ? undefined : target,
    });
  }
  return changes;
}

export function diffPaths(commit: string, head?: string) {
  return parseChangedPaths(
    git(
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--name-status",
      "-z",
      "--find-renames",
      commit,
      ...(head ? [head] : []),
      "--",
    ),
  );
}
