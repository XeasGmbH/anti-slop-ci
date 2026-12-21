# Contributing

Run `npm ci --ignore-scripts` with Node.js 24 and Git. Use `npm run format`, `npm test` and `npm run check` before opening a pull request.

Keep diagnostics specific, reproducible and actionable. For a built-in Oxlint rule, add the rule ID and severity to `src/rules.ts` and a real failing example to `tests/cases.json`. The suite compares every expected rule and severity with the native scanner output. Include a passing example for unusual syntax. For custom checks, cover the boundary value and the first failing value, then test both directions of the Git comparison.

Run `npm run benchmark` on performance-sensitive changes. Compare several runs on the same host and include Node.js and Git versions. Keep private customer code out of fixtures and reports.

## Releasing

Use a lightweight version tag on a green commit from main. Set the version in both package files before merging. For example, for version 1.1.0, push the tag with `git tag v1.1.0 && git push origin v1.1.0`.

[Release](.github/workflows/release.yml) checks the tag against the package version, then calls the same [Quality workflow](.github/workflows/ci.yml) used by pull requests. The packaged CLI checks the full repository on Node.js 22.13 and 24. The local Action checks the pull request diff or the full release tag in strict mode with formatting enabled. Both jobs must pass before publication.

The workflow publishes that tarball and its SHA-256 checksum on GitHub and advances the matching major Action tag. After npm registration it publishes the same tarball to npm using OIDC. To retry a failed job, rerun it from GitHub Actions. Never reuse a released version number.

### First npm release

When npm returns 404 for the package, the workflow creates the GitHub release and skips the registry upload. A maintainer can claim the package by publishing the verified asset from a clean directory. Use the npm account that should own the package. Complete any sign-in and two-factor prompts directly with npm.

```sh
gh release download v1.0.1 --repo XeasGmbH/anti-slop-ci
sha256sum --check SHA256SUMS
npm login
npm publish ./anti-slop-ci-1.0.1.tgz --access public --ignore-scripts
```

### Trusted publishing

Before the next release, protect the GitHub environment named `npm` and authorize the release workflow in npm. With a current npm CLI the maintainer can run the following command.

```sh
npm trust github anti-slop-ci --repo XeasGmbH/anti-slop-ci --file release.yml --env npm --allow-publish
```

[Trusted publisher configurations](https://docs.npmjs.com/trusted-publishers/) expire if the first successful OIDC publish does not happen within two days. Set this up when the next version is ready. No npm token is needed in GitHub secrets.
