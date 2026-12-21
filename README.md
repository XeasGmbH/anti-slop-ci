# Anti-Slop CI

Anti-Slop CI checks JavaScript and TypeScript for problems like unused code, duplicate functions and tests accidentally left on `test.only`.

Run it [in your terminal](#check-your-work-locally) before you push, or [on GitHub](#check-every-pull-request) whenever someone updates a pull request. **On pull requests, only new or worsening errors fail the check.** You can turn it on today without cleaning up the whole codebase first.

## Check your work locally

Open a terminal in **your project's root directory**, where the `.git` folder lives. Use Git and npm with Node.js 24 or newer. Node.js 22 also works from 22.13 onward.

Run this before you commit. You don't need to clone Anti-Slop CI or add it to your project.

```sh
npx --yes https://github.com/XeasGmbH/anti-slop-ci/releases/download/v1.0.0/anti-slop-ci-1.0.0.tgz --base HEAD
```

`npx` downloads the scanner. It reads your files locally and leaves them unchanged. No source code is uploaded.

| When | After `.tgz` | What gets checked |
| --- | --- | --- |
| Before a commit | `--base HEAD` | Staged and unstaged changes, plus new files Git doesn't ignore |
| Before opening a pull request | `--base origin/main` | All changes since your branch split from `main`, including local edits |
| For a project-wide report | No arguments | All supported files, including existing problems |

If your pull request targets another branch, use its name, for example `--base origin/develop`. Run `git fetch origin` first to update your local copy of the target branch.

### What a failure looks like

Suppose you ran one test while debugging and forgot to remove `.only`. The scanner prints the file, line, column and rule.

```text
error  tests/cart.test.ts:3:1  no-only
  Remove .only so the full test suite runs.
```

Open `tests/cart.test.ts` at line 3, make this change and rerun the same command.

```diff
-test.only("applies the discount", () => {
+test("applies the discount", () => {
```

An **error** fails the check. A **warning** lets it pass.

**Got `0 files checked` after committing?** The changes are already in `HEAD`. Use `--base origin/main` to include your commits.

## Check every pull request

Create **`.github/workflows/quality.yml` in your repository** and commit it. GitHub runs this workflow when a pull request opens, reopens or receives new commits.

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

The Action installs the scanner and compares the pull request with its target branch. `fetch-depth: 0` gives it the Git history needed for that comparison. If your existing workflow already checks out the PR head with full history, add just the last step.

Open the pull request's **Checks** tab to see the result. GitHub also marks affected lines in **Files changed**. To prevent merging after a failure, make **Anti-Slop CI** a required status check in the target branch's ruleset.

## What counts as a new problem?

Take a function that already exceeds the default limit of 50 non-empty lines. Here's what happens when you edit it on a branch.

| Change | Result for this rule |
| --- | --- |
| Shorten it from 90 lines to 65 | Pass |
| Change its logic and keep it at 90 lines | Pass |
| Grow it from 90 lines to 91 | Fail |
| Add a new 65-line function | Fail |

The same comparison applies to file size and complexity. If you copy a function, the report can point to the original even when it's in an unchanged file.

## Adjust the rules

Start with the defaults. For example, explicit TypeScript `any`, unreachable code and unused variables are errors. A possible duplicate with renamed variables is a warning.

The `strict` preset turns warnings into errors and flags code comments. To keep comments and enforce the other strict rules, create **`.anti-slop.json` in the project root**. The CLI and GitHub Action both read it.

```json
{
  "preset": "strict",
  "rules": {
    "no-comments": "off"
  }
}
```

Formatting is optional in both presets. Enable it with `--format-check` locally or `format-check: 'true'` under the Action's `with` block.

## What it covers

JavaScript, TypeScript, JSX and TSX get the full set of checks. Vue, Svelte and Astro files get Oxlint checks on their scripts. The scanner reads code without running it. Keep your tests and type checker in CI.

[Rule limits, ignore patterns and CLI options](https://github.com/XeasGmbH/anti-slop-ci/blob/main/docs/reference.md) · [Example violations](https://github.com/XeasGmbH/anti-slop-ci/blob/main/tests/cases.json) · [Contributing](https://github.com/XeasGmbH/anti-slop-ci/blob/main/CONTRIBUTING.md) · [MIT license](https://github.com/XeasGmbH/anti-slop-ci/blob/main/LICENSE)
