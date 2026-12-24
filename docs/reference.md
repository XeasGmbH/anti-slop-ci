# CLI and GitHub Action reference

[Quick start](../README.md) · [Options](#options) · [Configuration](#configuration) · [Exit codes](#exit-codes) · [Troubleshooting](#troubleshooting)

## Pick a comparison

Run commands from the root of your Git repository. The scanner uses the files on disk, including edits you have not staged and new files that Git does not ignore.

| Goal | Command | What it compares |
| --- | --- | --- |
| Check before committing | `npx anti-slop-ci --base HEAD` | Working tree against the last commit |
| Review a branch | `npx anti-slop-ci --base origin/main` | Working tree against the common ancestor of your branch and `origin/main` |
| Audit a project | `npx anti-slop-ci` | All supported files in the current directory, including old findings |

Before a branch check, run `git fetch origin`. Substitute your actual target, such as `origin/develop`. A full scan works outside Git too.

For repeatable local runs, install the scanner in the project and commit the updated manifest and lockfile.

```sh
npm install --save-dev anti-slop-ci
npx anti-slop-ci --base origin/main --format json
```

## Options

| CLI | Action input | Effect |
| --- | --- | --- |
| `--base <ref>` | `base` | Compare with a target branch or commit. The action defaults to the PR base SHA. |
| `--preset standard` or `--preset strict` | `preset` | Override the preset from the config file. Individual rule settings still apply. |
| — | `allow-config: 'false'` | Fail if the checkout contains a root `.anti-slop.json`. Use this with `preset: strict` to prevent per-project overrides. |
| `--format-check` | `format-check: 'true'` | Require Oxfmt defaults. |
| `--format text` | — | Print findings and a summary. This is the CLI default. |
| `--format json` | — | Print one report for another tool to read. |
| `--format github` | — | Emit GitHub annotations. The Action uses this automatically. |
| `--list-rules` | — | Show effective levels and numeric limits without scanning. |
| `--version` or `--help` | — | Print the installed version or usage examples. |

### GitHub Actions

Start with the [complete workflow](../README.md#check-every-pull-request). To require strict checks and formatting, replace the scanner step with this one.

```yaml
- uses: XeasGmbH/anti-slop-ci@v1
  with:
    preset: strict
    format-check: 'true'
```

For a reproducible GitHub Actions setup, use a reviewed commit SHA instead of the moving `v1` tag. The action uses Node.js 24 and Bash. On events other than pull requests it checks the full tree unless you specify a base.

## How comparisons work

- **Full scan** checks the current directory. In Git this includes tracked files and non-ignored untracked files. Outside Git it walks the directory tree.
- **Diff scan** compares the working tree against the common ancestor of `HEAD` and `--base`. It covers committed, staged, unstaged and untracked changes. Stage moves with `git mv` for rename detection. A missing ref or shallow history without a merge base is an error.
- **Existing findings** are matched within a file by rule and scope. Moving a function down a few lines generally preserves the match. Renaming it can change the match. The scanner pairs repeated findings from largest to smallest and reports new findings and increases.
- **Duplicate detection** compares top-level function bodies of at least 12 syntax nodes, ignoring source positions and comments. A second comparison normalizes local bindings. The check reports growth in a duplicate group. Unchanged files can be read to find the original. Only changed files and their baselines are sent to Oxlint in diff mode.
- **Formatting** is opt-in. Oxfmt checks its defaults without writing files. A formatting violation counts once per file, so an already unformatted file is tolerated in diff mode.

The scanner reads source as data. It runs one Oxlint batch on temporary local copies, with a built-in JSON configuration, isolated from project plugins and scripts. It removes the temporary directory after the scan. Use a trusted runner and review changes to `.anti-slop.json` like other CI policy changes.

## Rules and presets

The default preset is `standard`. Use `strict` to promote warnings to errors and flag code comments. Formatting starts off in both presets. Run `npx anti-slop-ci --list-rules` to see the active rules and limits. See [examples for the built-in Oxlint rules](../tests/cases.json) and [the rule catalog](../src/rules.ts).

| Configurable limit | Default |
| --- | ---: |
| `max-file-lines` | 300 non-empty lines |
| `max-function-lines` | 50 non-empty lines |
| `max-component-lines` | 80 for capitalized functions containing JSX |
| `max-complexity` | 12 |
| `max-expression-depth` | 6 nested operations on a line |
| `max-regex-length` | 64 pattern characters in a regex literal |

### Negative UI assertions

`no-stale-ui-assertion` warns in standard mode and fails in strict mode. It checks direct Testing Library queries such as `expect(screen.queryByText("Old menu")).toBeNull()` and `expect(screen.queryByRole("button", { name: "Old menu" })).not.toBeInTheDocument()`. Removing the last matching label from application code can flag an unchanged test in a diff scan.

The scanner compares static strings and simple literal patterns with text in scanned JavaScript and TypeScript application files and the same test file. It normalizes case and whitespace and excludes test titles and the labels of other absence checks. The check is heuristic. Unrelated text can match, and translations, generated labels and external fixtures can be missing. Dynamic queries, complex patterns and mock calls require review.

When removing a feature, test the current user flow. Keep checks for actual behavior such as denying access or hiding a secret. Use the fixture value directly for data-driven assertions. Set `"no-stale-ui-assertion": "off"` under `rules` to disable this check.

## Configuration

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

This example keeps comments, lowers two size limits, treats similar functions as warnings and checks formatting.

1. A CLI or Action preset takes precedence over the file's preset.
2. Each entry under `rules` overrides that preset. Use `error` to fail the check, `warn` to report without failing or `off` to disable a rule. A positive integer changes a limit without changing its severity.
3. `--format-check` always makes formatting errors blocking.

Use forward slashes in ignore patterns. Paths start at the scan root. For example, `generated/**` skips the top-level generated folder, while `**/vendor/**` matches vendor folders at any depth. Negation and brace expansion are disabled.

## Coverage and exclusions

- Full checks run on JS, JSX, TS, TSX, MJS, CJS, MTS and CTS. They work with backend services, browser apps, CLI tools, libraries and frameworks. Vue, Svelte and Astro files receive Oxlint script checks. Component templates and framework builds are outside the scanner.
- Tests and fixtures skip production size, complexity and duplicate checks. The scanner skips build outputs, dependencies, declarations, minified files, `*.generated.*` and symlinks.
- `tsconfig.json` and `tsconfig.*.json` accept JSONC. The check flags explicit `strict: false` and missing strict mode in standalone configs. It does not resolve inherited settings. Run your own typechecker and tests alongside the scanner.
- Checks use syntax and scoped heuristics. They can miss equivalent implementations or flag intentional similarities. Projects using different conventions can tune individual rules.

## Read the report

Use `--format json` to process results in a script. For example, a scan of two files with a focused test can return this report.

```json
{
  "scanned": 2,
  "ignored": 0,
  "errors": 1,
  "warnings": 0,
  "findings": [
    {
      "path": "tests/cart.test.ts",
      "line": 1,
      "column": 1,
      "rule": "no-only",
      "severity": "error",
      "message": "Remove .only so the full test suite runs."
    }
  ]
}
```

Lines and columns start at 1. Severity is `error` or `warn`. The `ignored` count refers to existing findings matched on checked files. Files excluded by ignore patterns do not contribute to it.

### Exit codes

| Exit code | Meaning |
| ---: | --- |
| 0 | No blocking findings |
| 1 | At least one blocking finding |
| 2 | Invalid configuration, parsing failure, unavailable baseline or tool error |

## Troubleshooting

| Symptom | What to do |
| --- | --- |
| `0 files checked` after a commit | Compare with the target branch instead of `HEAD`. Check file extensions and exclusions. |
| `Cannot compare with origin/main` | Run `git fetch origin` and check the branch name with `git branch -r`. In Actions, set `fetch-depth: 0`. |
| `Run --base from the root` | Use `git rev-parse --show-toplevel` to locate the root. Outside Git, omit `--base`. |
| `Unknown rule` or `Invalid value` | Check the spelling and value in `.anti-slop.json`. Use a positive integer only for a rule in the limits table. |
| CI and local results differ | Compare the target branch, checkout, installed version, preset and formatting options. Local edits count too. |
| A script cannot read the JSON report | Check the exit code. For code 2, read the diagnostic on standard error. |

[Report a problem](https://github.com/XeasGmbH/anti-slop-ci/issues) with a small example, the command, and the versions from `node --version` and `npx anti-slop-ci --version`. Remove private code and credentials first.

## Custom checks in Node.js

Install the package with `npm install --save-dev anti-slop-ci`. Use the Node.js API when you have a rule that belongs to your project, such as a limit on the number of entries in a text file. Save this example as `review.mjs` and run `node review.mjs` from the repository root after fetching your target branch.

```js
import { reviewChanges } from "anti-slop-ci";

const { findings } = reviewChanges({
  base: "origin/main",
  include: (path) => path.endsWith(".txt"),
  inspect(path, source) {
    const count = source.split(/\r?\n/).filter((line) => line.trim()).length;
    const amount = Math.max(0, count - 100);
    return { findings: amount ? [{ path, key: "entries", amount }] : [] };
  },
});

for (const item of findings) {
  console.error(item.path, "exceeds the limit by", item.amount);
}
process.exitCode = findings.length ? 1 : 0;
```

If the Action already runs the scanner, you can install only the comparison API. Open the [latest release](https://github.com/XeasGmbH/anti-slop-ci/releases/latest), copy the link to `anti-slop-review-<version>.tgz` and run `npm install --save-dev <link>`. Import from `anti-slop-review` in the example above. This package has no dependencies or CLI. Commit your lockfile to pin the archive and its integrity hash.

Unlike the working-tree CLI, `reviewChanges` compares the supplied commit directly with the committed `HEAD`. On a GitHub pull request merge commit, pass `HEAD^1` as `base` to compare against the target commit GitHub tested. To compare from the branch point instead, pass the output of `git merge-base origin/main HEAD`. Both commits must be available locally.

- `inspect` runs synchronously on the selected files in each revision. Return an array under `findings`. Give each finding a stable string `key` and a positive numeric `amount`. Use 1 for a yes/no check. Matching runs separately per file, follows renames and pairs the highest amounts first.
- The result contains `findings`, a set of selected current paths in `changedPaths`, the total Git path count in `changedCount` and an array of growing groups in `duplicates`. You decide which findings should fail CI.
- To detect copies, also return `implementations` with a string `key` per item. Supply an optional `includeUnchanged(path)` filter to look for matching implementations in unchanged tracked files. For these files, the third argument to `inspect` has `duplicatesOnly: true`. Their findings are ignored.
- For data you already collected, use `findRegressions(before, after)`, `findDuplicateGroups(items)` or `findNewDuplicateGroups(before, after)`. The package also exports `parseChangedPaths` for NUL-delimited Git name-status output, `lineCounts` for cumulative non-empty line counts, and `lintMeasurements(path, messages, options)` for ESLint diagnostics. The latter accepts a `scope(line, column)` function and a `complexityLimit`. Fatal diagnostics stop the review.

The API runs only the callbacks you provide. Keep the CLI or Action in your workflow for the built-in checks.
