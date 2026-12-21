# Anti-Slop CI

Block new problems in JavaScript and TypeScript pull requests without making the team fix every old warning first.

Say your limit is 50 lines per function. You open a 90-line function to fix a bug. Cut it to 65 lines and the check passes. Leave it at 90 and it still passes. Add a line and it fails.

## Try it on your branch

From the project root, run this with Node.js 22.13+ on the 22.x line or Node.js 24+.

```sh
npx --yes https://github.com/XeasGmbH/anti-slop-ci/releases/download/v1.0.0/anti-slop-ci-1.0.0.tgz --base origin/main
```

Replace `origin/main` with your target branch. Omit `--base origin/main` for a full scan. The first run downloads the tool. Your code stays on your machine.

If you copy a function from another file, the report points to both places.

```text
error  src/cart.ts:4:8  duplicate-function
  sumCart matches src/totals.ts:9 (sumItems). Reuse the existing implementation.
```

The original file can be outside the diff. The scanner compares function bodies and can also flag copies with renamed local variables.

## Run it on every pull request

Save this as `.github/workflows/quality.yml`.

```yaml
name: Code quality
on: pull_request
permissions:
  contents: read
jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
          persist-credentials: false
          ref: ${{ github.event.pull_request.head.sha }}
      - uses: XeasGmbH/anti-slop-ci@v1
```

The action picks the PR base automatically and annotates the affected lines. It installs its own dependencies. You can run it before installing yours.

Already have a checkout with full history? Add just the last step. Other CI systems can run the same `npx` command as above.

## What gets flagged?

- **Errors** include unreachable code, unused variables, explicit `any`, focused tests such as `it.only`, and duplicate implementations.
- **Warnings** include unnecessary array scans, repeated copies of an accumulator, and helpers that capture no component state.
- **Strict mode** turns warnings into errors and flags code comments. Formatting is a separate opt-in check.

[Oxlint](https://oxc.rs/docs/guide/usage/linter) runs the general rules. The [Oxc parser](https://oxc.rs/docs/guide/usage/parser) supports the custom checks. [Oxfmt](https://oxc.rs/docs/guide/usage/formatter) checks formatting without rewriting files. No API key, AI service or telemetry.

The full checks work on JavaScript, TypeScript, JSX and TSX, including Node.js services and frontend frameworks. Vue, Svelte and Astro files get Oxlint checks on their scripts. Keep running your typechecker and tests alongside this check.

## Change the defaults

You can start without a config file. For example, to keep useful comments while blocking warnings, add `.anti-slop.json` at the project root.

```json
{
  "preset": "strict",
  "rules": {
    "no-comments": "off",
    "max-function-lines": 40
  },
  "ignore": ["generated/**"]
}
```

See the [reference](https://github.com/XeasGmbH/anti-slop-ci/blob/main/docs/reference.md) for rule limits, Git comparisons, JSON output and exit codes. The [test cases](https://github.com/XeasGmbH/anti-slop-ci/blob/main/tests/cases.json) show real examples for each rule in the Oxlint preset.

[Contributing](https://github.com/XeasGmbH/anti-slop-ci/blob/main/CONTRIBUTING.md) · [MIT license](https://github.com/XeasGmbH/anti-slop-ci/blob/main/LICENSE)
