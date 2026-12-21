#!/usr/bin/env bash
set -euo pipefail

version=$(node -p "require('./package.json').version")
archive="anti-slop-ci-$version.tgz"
npm pack --ignore-scripts

project=$(mktemp -d)
trap 'rm -rf "$project"' EXIT
review="anti-slop-review-$version.tgz"
mkdir "$project/review" "$project/client" "$project/scanner"
cp dist/{git,metrics,review}.{js,d.ts} LICENSE "$project/review/"
node -e '
  const { version, type, engines, license, repository } = require("./package.json");
  console.log(JSON.stringify({
    name: "anti-slop-review", version, type, engines, license, repository,
    main: "./review.js", types: "./review.d.ts", private: true
  }));
' > "$project/review/package.json"
npm pack "$project/review" --ignore-scripts
sha256sum "$archive" "$review" > SHA256SUMS

npm install --prefix "$project/client" --no-audit --no-fund --ignore-scripts "$PWD/$review"
(
  cd "$project/client"
  node --input-type=module -e '
    import { findRegressions, reviewChanges } from "anti-slop-review";
    import assert from "node:assert/strict";
    import lock from "./package-lock.json" with { type: "json" };
    const finding = { key: "size", amount: 1 };
    assert.deepEqual(findRegressions([], [finding]), [finding]);
    assert.equal(typeof reviewChanges, "function");
    assert.deepEqual(Object.keys(lock.packages), ["", "node_modules/anti-slop-review"]);
  '
)
npm install --prefix "$project/scanner" --no-audit --no-fund --ignore-scripts "$PWD/$archive"
cli="$project/scanner/node_modules/.bin/anti-slop-ci"
test "$("$cli" --version)" = "$version"
"$cli" --preset strict --format-check --format github

cd "$project/scanner"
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
