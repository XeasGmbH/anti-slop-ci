#!/usr/bin/env bash
set -euo pipefail

version=$(node -p "require('./package.json').version")
archive="anti-slop-ci-$version.tgz"
npm pack --ignore-scripts
sha256sum "$archive" > SHA256SUMS

project=$(mktemp -d)
trap 'rm -rf "$project"' EXIT
npm install --prefix "$project" --no-audit --no-fund --ignore-scripts "$PWD/$archive"
cli="$project/node_modules/.bin/anti-slop-ci"
test "$("$cli" --version)" = "$version"
"$cli" --preset strict --format-check --format github

cd "$project"
node --input-type=module -e '
  import { findRegressions } from "anti-slop-ci";
  import assert from "node:assert/strict";
  const finding = { key: "size", amount: 1 };
  assert.deepEqual(findRegressions([finding], [finding]), []);
'
echo 'export const value = 42;' > example.ts
"$cli" --preset strict --format-check

echo 'debugger;' > example.ts
status=0
"$cli" --format json > report.json || status=$?
test "$status" = 1
node -e 'require("node:assert/strict").equal(require("./report.json").findings[0].rule, "no-debugger")'
