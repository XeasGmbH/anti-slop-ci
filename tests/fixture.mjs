import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

export function fixture() {
  const cwd = mkdtempSync(join(tmpdir(), "quality-tests-"));
  function git(...args) {
    return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  }
  function put(path, content) {
    const target = join(cwd, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  }
  function invoke(...args) {
    return spawnSync(process.execPath, [cli, ...args], {
      cwd,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
  }
  function check(...args) {
    const result = invoke("--format", "json", ...args);
    assert.ok([0, 1].includes(result.status), result.stderr);
    const output = JSON.parse(result.stdout);
    assert.equal(result.status, Number(output.errors > 0));
    return output;
  }
  function commit() {
    git("add", "--all");
    git("-c", "user.name=Tester", "-c", "user.email=test@example.com", "commit", "-qm", "Fixture");
  }
  git("init", "-q", "-b", "main");
  return {
    cwd,
    put,
    git,
    commit,
    invoke,
    check,
    close: () => rmSync(cwd, { force: true, recursive: true }),
  };
}
