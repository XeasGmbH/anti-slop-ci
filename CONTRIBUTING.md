# Contributing to Anti-Slop CI

## Reproduce a problem

[Open an issue](https://github.com/XeasGmbH/anti-slop-ci/issues) with the smallest example you can share, the command you ran, the expected result and the actual output. Include `node --version`, `git --version` and `npx anti-slop-ci --version`. For a comparison issue, show the code before and after the edit. Keep customer code, credentials and private paths out of examples and logs.

## Run the checks locally

Use Git and Node.js 24. From the repository root, install the locked dependencies and run the test suite.

```sh
npm ci --ignore-scripts
npm test
```

The test command compiles the CLI into `dist/`. Use it to try a change before opening a pull request.

```sh
node dist/cli.js --base HEAD
npm run check
```

The second command checks the whole project with strict rules and formatting enabled. If formatting fails, `npm run format` rewrites source and test files. Review the diff and run the checks again.

## Change a rule

1. Reproduce the problem with a failing example. Include a passing example if similar code should stay valid.
2. For an Oxlint rule, add the rule ID and severity to [the catalog](src/rules.ts) and an example to [the test cases](tests/cases.json). The suite compares rule IDs and severities with the scanner output.
3. For a custom limit, test the boundary and the first value over it. In a Git comparison, verify that making the problem worse fails and improving it passes.
4. Write a diagnostic that tells the reader what to change. Update the [reference](docs/reference.md) when a default or option changes.

For performance changes, run `npm run benchmark` several times on the same machine. Include the Node.js and Git versions with your results.

## Publish a release

Maintainers start a release by pushing a version tag. A merge to `main` runs the quality checks only.

1. In a pull request, run `npm version patch --no-git-tag-version --ignore-scripts` for a patch release. Choose `minor` or `major` when appropriate. Commit both `package.json` and `package-lock.json`.
2. After merging, check that [Quality](https://github.com/XeasGmbH/anti-slop-ci/actions/workflows/ci.yml) passed for the exact commit. Fetch `main` and check out that commit.
3. Create a lightweight tag matching the version in the manifest. For example, for version 1.2.3 run `git tag v1.2.3` followed by `git push origin v1.2.3`. Never move a published version tag.
4. Follow the [Release run](https://github.com/XeasGmbH/anti-slop-ci/actions/workflows/release.yml). Check that the release assets include both packages and `SHA256SUMS`. Once npm finishes processing, verify the version with `npm view anti-slop-ci@1.2.3 version`, substituting your version.

The [release workflow](.github/workflows/release.yml) checks the version and confirms the tagged commit is on `main`. It runs the [same checks as pull requests](.github/workflows/ci.yml) on Node.js 22.13 and 24. The workflow tests the CLI and the standalone comparison API in isolated projects. It attaches both archives and their checksums to the GitHub release, advances the major Action tag and publishes the CLI package to npm with provenance.

### If publishing fails

- **Validation fails.** Check the tag, both version fields and the commit's history on `main`. Fix the cause before creating a new release.
- **npm reports `ENEEDAUTH`.** Check the trusted publisher for `anti-slop-ci`. It must match repository `XeasGmbH/anti-slop-ci`, file `release.yml`, environment `npm` and direct publishing permission. The GitHub environment allows version tags matching `v*.*.*`. The npm job needs `id-token: write`. [How npm trusted publishing works](https://docs.npmjs.com/trusted-publishers/).
- **GitHub succeeded but npm failed.** Check whether the version already exists on npm. If the upload failed, fix the cause and choose **Re-run failed jobs** on the original release run. This reuses the tested archive.
- **npm accepted the upload but the version is missing.** Registry processing can take a few minutes. Check the exact version again before retrying. To verify the download, compare its SHA-256 digest with the release's `SHA256SUMS`.
