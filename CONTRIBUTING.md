# Contributing

Run `npm ci --ignore-scripts` with Node.js 24 and Git. Use `npm run format`, `npm test` and `npm run check` before opening a pull request.

Keep diagnostics specific, reproducible and actionable. For a built-in Oxlint rule, add the rule ID and severity to `src/rules.ts` and a real failing example to `tests/cases.json`. The suite compares every expected rule and severity with the native scanner output. Include a passing example for unusual syntax. For custom checks, cover the boundary value and the first failing value, then test both directions of the Git comparison.

Run `npm run benchmark` on performance-sensitive changes. Compare several runs on the same host and include Node.js and Git versions. Keep private customer code out of fixtures and reports.

## Releasing

1. Confirm ownership of the GitHub repository and the npm package name. Verify the license and package metadata.
2. Run the full CI suite on the release commit. Inspect `npm pack --dry-run` and test the tarball in a separate project.
3. For the initial npm publication, sign in as a maintainer and publish the reviewed tarball with `npm publish ./anti-slop-ci-1.0.0.tgz --access public`. For later versions, configure npm trusted publishing for `XeasGmbH/anti-slop-ci`, workflow `release.yml` and protected environment `npm`. Dispatch the Publish workflow from main.
4. Tag the tested commit with the package version, e.g. `v1.0.0`. Create or update the compatible major tag `v1` after checking the action. Attach the tarball and release notes to the GitHub release. Verify both public quick-start commands in a clean project.
