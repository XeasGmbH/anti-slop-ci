# Anti-Slop CI

Catch new JavaScript and TypeScript quality problems before they merge.

A 90-line function can shrink to 65 lines and pass. Grow it to 91 and the check fails. The default limit is 50. You can adopt that limit today, even if your codebase is years old.

Anti-Slop CI uses [Oxlint](https://oxc.rs/docs/guide/usage/linter), the Oxc parser and optional [Oxfmt](https://oxc.rs/docs/guide/usage/formatter). It runs locally, without AI, telemetry or code uploads. It checks code regardless of who wrote it.

## Quick start

Use Node.js 22.13+ on the 22.x line, or Node.js 24+. Run from your project root.

From a downloaded release package, replace the path with the location of your tarball.

```sh
npx --yes --package=/path/to/anti-slop-ci-1.0.0.tgz anti-slop-ci
```

Once the package is published on npm, pin a version for CI.

```sh
npx --yes anti-slop-ci@1.0.0
npx --yes anti-slop-ci@1.0.0 --base origin/main
npx --yes anti-slop-ci@1.0.0 --base origin/main --preset strict --format-check
```

Or install the tarball or released package as a development dependency, commit the lockfile and use `npx anti-slop-ci`.

Example output for a new function copied from a file outside the diff

```text
Anti-Slop CI
error  src/cart.ts:4:8  duplicate-function
  sumCart matches src/totals.ts:9 (sumItems). Reuse the existing implementation.
1 files checked, 1 errors, 0 warnings, 0 existing findings ignored.
```

## GitHub Actions

After the first release, add this workflow to `.github/workflows/quality.yml`. Use a reviewed commit SHA instead of the major tag for immutable builds.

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

The action installs its own locked dependencies with lifecycle scripts disabled and reports findings as file annotations. It uses the pull request base SHA automatically. Other events run a full scan unless you supply `base`. Optional inputs are `preset` and `format-check: 'true'`. It needs no write permissions, secrets or customer dependency installation.

GitLab, Bitbucket and other CI runners can use the same CLI. Fetch the target branch and sufficient history for `git merge-base`.

## How comparisons work

- **Full scan** checks the current directory. In Git this includes tracked files and non-ignored untracked files. Outside Git it walks the directory tree.
- **Diff scan** compares the working tree against the common ancestor of `HEAD` and `--base`. It covers committed, staged, unstaged and untracked changes. Stage moves with `git mv` for rename detection. A missing ref or shallow history without a merge base is an error.
- **Existing debt** is matched within a file by rule and scope, allowing line shifts. Repeated findings are paired from largest to smallest. Counts and numeric limits can stay the same or improve. Renaming a function can change its identity. The ignored count includes matched findings on checked files.
- **Duplicate detection** compares top-level function bodies of at least 12 syntax nodes, ignoring source positions and comments. A second comparison normalizes local bindings. The check reports growth in a duplicate group. Unchanged files can be read to find the original. Only changed files and their baselines are sent to Oxlint in diff mode.
- **Formatting** is opt-in. Oxfmt checks its defaults without writing files. A formatting violation counts once per file, so an already unformatted file is tolerated in diff mode.

The scanner reads source as data. It runs one Oxlint batch on temporary local copies, with a built-in JSON configuration, isolated from project plugins and scripts. It removes the temporary directory after the scan. Use a trusted runner and review changes to `.anti-slop.json` like other CI policy changes.

## Rules and presets

The standard preset has 125 errors and 54 warnings. Strict promotes warnings to errors and rejects code comments. Formatting remains opt-in. Run `anti-slop-ci --list-rules` for effective levels and limits. [Executable examples](tests/cases.json) cover every rule in the built-in [Oxlint catalog](src/rules.ts).

| Area | Examples |
| --- | --- |
| Correctness | Constant comparisons, missing returns, unsafe optional chaining, duplicate branches, unreachable code |
| Maintainability | Unused code, strict comparisons, required braces, redundant assignments, nested ternaries |
| Async | Multiple promise settlements, async executors, invalid promise arguments, sequential awaits inside Promise.all |
| Performance | Repeated accumulator copies, redundant spreads, unnecessary array scans |
| TypeScript | Explicit `any`, unsafe assertions, type-only imports, duplicate enum values, strict compiler options |
| Tests | Focused tests, disabled tests, duplicate titles and hooks, invalid assertions |
| Reuse | Copied functions, renamed local bindings, component helpers that capture no component state |

| Configurable limit | Default |
| --- | ---: |
| `max-file-lines` | 300 non-empty lines |
| `max-function-lines` | 50 non-empty lines |
| `max-component-lines` | 80 for capitalized functions containing JSX |
| `max-complexity` | 12 |
| `max-expression-depth` | 6 nested operations on a line |
| `max-regex-length` | 64 pattern characters in a regex literal |

### Configuration

No configuration is required. To change the defaults, create `.anti-slop.json` at the scan root.

```json
{
  "preset": "strict",
  "rules": {
    "max-function-lines": 40,
    "max-file-lines": 250,
    "no-comments": "off",
    "similar-function": "warn",
    "format": "error"
  },
  "ignore": ["generated/**", "**/vendor/**"]
}
```

Set a rule to `error`, `warn` or `off`, or set a limit above to a positive integer. The CLI preset overrides the configured preset. Explicit rule overrides then apply. `--format-check` always enables blocking format checks. Ignore patterns are scan-root-relative globs using `/`.

### Coverage and limits

- Full checks run on JS, JSX, TS, TSX, MJS, CJS, MTS and CTS. They work with backend services, browser apps, CLI tools, libraries and frameworks. Vue, Svelte and Astro files receive Oxlint script checks. Component templates and framework builds are outside the scanner.
- Tests and fixtures skip production size, complexity and duplicate checks. The scanner skips build outputs, dependencies, declarations, minified files, `*.generated.*` and symlinks.
- `tsconfig.json` and `tsconfig.*.json` accept JSONC. The check flags explicit `strict: false` and missing strict mode in standalone configs. It does not resolve inherited settings. Run your own typechecker and tests alongside the scanner.
- Checks use syntax and scoped heuristics. They can miss equivalent implementations or flag intentional similarities. Projects using different conventions can tune individual rules.

## Automation

`--format text` is the default. `--format github` emits annotations. `--format json` prints `scanned`, `ignored`, `errors`, `warnings` and a `findings` array. Every finding has a path, one-based line and column, rule, severity and message.

| Exit code | Meaning |
| ---: | --- |
| 0 | No blocking findings |
| 1 | At least one blocking finding |
| 2 | Invalid configuration, parsing failure, unavailable baseline or tool error |

## Development

```sh
npm ci --ignore-scripts
npm test
npm run check
npm run benchmark
```

The benchmark creates a temporary Git repository with 1,000 TypeScript files, then checks the full tree, a one-file change and a change containing a copy from an untouched file. Set `BENCH_FILES` to change its size. Reported times include CLI startup and exclude dependency installation. CI also runs this scanner on its own source in strict mode with formatting enabled.

See [Contributing](CONTRIBUTING.md) for rule tests and release instructions.

[MIT](LICENSE)
