# Security updates

Routine dependency version updates are disabled. Dependabot security pull requests are checked against the GitHub Advisory Database; non-critical updates are closed, while critical npm fixes are approved and set to auto-merge after the required CI checks pass.

For this automation to operate after it is pushed, the repository must have the dependency graph, Dependabot alerts, Dependabot security updates, and pull request auto-merge enabled. GitHub Actions must have read and write workflow permissions and be allowed to create and approve pull requests. The `main` branch must also require the `build` status check from the CI workflow before merging.

The security workflow accepts changes only to `package.json` and `package-lock.json`. It never checks out or executes pull request code in the privileged `pull_request_target` context.
