# CLI and Action reference

Use the [quick start](../README.md) to run the scanner directly, or install the release in your project to keep it in your lockfile.

```sh
npm install --save-dev https://github.com/XeasGmbH/anti-slop-ci/releases/download/v1.0.0/anti-slop-ci-1.0.0.tgz
npx anti-slop-ci --base origin/main --format json
```

| CLI | Action input | Effect |
| --- | --- | --- |
| `--base <ref>` | `base` | Compare with a target branch or commit. The action defaults to the PR base SHA. |
| `--preset strict` | `preset: strict` | Promote warnings and enable the comments rule. |
| `--format-check` | `format-check: 'true'` | Require Oxfmt defaults. |
| `--format json` | — | Emit one JSON report. The action uses `github`. |
| `--list-rules` | — | Show effective levels and numeric limits without scanning. |

For a reproducible GitHub Actions setup, use a reviewed commit SHA instead of the moving `v1` tag. The action uses Node.js 24 and Bash. On events other than pull requests it checks the full tree unless you specify a base.

## How comparisons work

- **Full scan** checks the current directory. In Git this includes tracked files and non-ignored untracked files. Outside Git it walks the directory tree.
- **Diff scan** compares the working tree against the common ancestor of `HEAD` and `--base`. It covers committed, staged, unstaged and untracked changes. Stage moves with `git mv` for rename detection. A missing ref or shallow history without a merge base is an error.
- **Existing debt** is matched within a file by rule and scope, allowing line shifts. Repeated findings are paired from largest to smallest. Counts and numeric limits can stay the same or improve. Renaming a function can change its identity. The ignored count includes matched findings on checked files.
- **Duplicate detection** compares top-level function bodies of at least 12 syntax nodes, ignoring source positions and comments. A second comparison normalizes local bindings. The check reports growth in a duplicate group. Unchanged files can be read to find the original. Only changed files and their baselines are sent to Oxlint in diff mode.
- **Formatting** is opt-in. Oxfmt checks its defaults without writing files. A formatting violation counts once per file, so an already unformatted file is tolerated in diff mode.

The scanner reads source as data. It runs one Oxlint batch on temporary local copies, with a built-in JSON configuration, isolated from project plugins and scripts. It removes the temporary directory after the scan. Use a trusted runner and review changes to `.anti-slop.json` like other CI policy changes.

## Rules and presets

The standard preset has 125 errors and 54 warnings. Strict promotes warnings to errors and rejects code comments. Formatting remains opt-in. Run `anti-slop-ci --list-rules` for effective levels and limits. [Executable examples](../tests/cases.json) cover every rule in the built-in [Oxlint catalog](../src/rules.ts).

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
