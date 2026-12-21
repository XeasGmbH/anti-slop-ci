# Anti-Slop CI

Catch new problems in JavaScript and TypeScript before you merge. Anti-Slop CI spots mistakes such as a forgotten `test.only`, an unused variable or a function copied from another file. It runs locally or on your GitHub runner. Your source code stays there.

**Already have a backlog?** With a comparison branch, the check fails only when you introduce an error or make an existing one worse. For example, the default limit is 50 non-empty lines per function. Shortening a 90-line function to 65 passes that rule. Growing it to 91 fails.

[Check a pull request](#check-every-pull-request) · [Configure rules](#choose-your-rules) · [CLI reference](https://github.com/XeasGmbH/anti-slop-ci/blob/main/docs/reference.md) · [Troubleshooting](https://github.com/XeasGmbH/anti-slop-ci/blob/main/docs/reference.md#troubleshooting)

## Try it locally

Use Node.js 24 or newer, or Node.js 22.13+ on the 22.x line. Open a terminal in your project's root directory. To check **what you have changed since your last commit**, run

```sh
npx anti-slop-ci --base HEAD
```

On the first run, npm may ask to install the scanner. It reads your files without changing them. Choose the command that fits your work.

| I want to check… | Command |
| --- | --- |
| Staged, unstaged and new files before committing | `npx anti-slop-ci --base HEAD` |
| My entire branch, including local edits | `npx anti-slop-ci --base origin/main` |
| All supported files, including existing issues | `npx anti-slop-ci` |

For a branch check, run `git fetch origin` first. Replace `origin/main` with your pull request's target branch if it differs. A full scan works outside Git too.

**Seeing `0 files checked`?** After a commit, `HEAD` already includes your changes. Compare with `origin/main` to include those commits.

## Fix a failing check

Suppose you ran one test while debugging and left `.only` in the file.

```text
error  tests/cart.test.ts:1:1  no-only
  Remove .only so the full test suite runs.
```

Open `tests/cart.test.ts` at line 1, column 1. Remove `.only` so your test runner can run the other tests too.

```diff
-test.only("applies the discount", () => {
+test("applies the discount", () => {
```

Run the same check again. **Errors** fail the check. **Warnings** let it pass. The summary counts existing findings that the comparison ignored.

## Check every pull request

Save this as `.github/workflows/quality.yml` in your repository and commit it. The Action sets up Node.js, installs its own dependencies and compares the pull request with its target branch.

```yaml
name: Code quality
on: pull_request
permissions:
  contents: read

jobs:
  quality:
    name: Anti-Slop CI
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
          persist-credentials: false
          ref: ${{ github.event.pull_request.head.sha }}
      - uses: XeasGmbH/anti-slop-ci@v1
```

Already checking out the pull request's head commit with full history? Add just the last step. Keep `fetch-depth: 0` so Git can find where the branches split.

Open **Checks → Anti-Slop CI** on the pull request. GitHub annotates affected lines in **Files changed**. To block merges on failure, make this check required in the target branch's ruleset.

## Choose your rules

The default preset catches issues such as unreachable code and explicit TypeScript `any`. It warns about possible duplicates with renamed variables. Run `npx anti-slop-ci --list-rules` to see the active rules and limits.

The `strict` preset promotes warnings to errors and flags code comments. If your team wants strict checks while keeping comments, save this as `.anti-slop.json` in the project root. Both the CLI and the Action read it.

```json
{
  "preset": "strict",
  "rules": {
    "no-comments": "off"
  }
}
```

Formatting is optional. Add `--format-check` locally or set `format-check: 'true'` in the Action's `with` block. [See the options, file exclusions and examples](https://github.com/XeasGmbH/anti-slop-ci/blob/main/docs/reference.md).

## Already have your own checks?

Use the [Node.js review API](https://github.com/XeasGmbH/anti-slop-ci/blob/main/docs/reference.md#custom-checks-in-nodejs) to compare the results of your own rules across Git commits. You supply the rule and decide which files it checks. Anti-Slop CI handles renames, repeated findings and duplicate groups.

## What gets checked?

JavaScript, JSX, TypeScript and TSX get the full set of checks. Vue, Svelte and Astro files get Oxlint checks on their scripts. The scanner reads code without running it. Keep your tests and type checker in CI.

[GitHub Marketplace](https://github.com/marketplace/actions/anti-slop-ci) · [npm](https://www.npmjs.com/package/anti-slop-ci) · [Report an issue](https://github.com/XeasGmbH/anti-slop-ci/issues) · [Contributing](https://github.com/XeasGmbH/anti-slop-ci/blob/main/CONTRIBUTING.md) · [MIT license](https://github.com/XeasGmbH/anti-slop-ci/blob/main/LICENSE)
