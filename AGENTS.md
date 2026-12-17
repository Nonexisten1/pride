# Repository Guidelines

## Project structure and module organization

Keep the primary checkout on a clean `main`. Fetch `origin/main`, update
`main` with `git merge --ff-only origin/main`, then create a separate worktree
and branch from `origin/main` for each task. Use the same Git installation
for the worktree throughout its lifetime (Windows Git for the local PR runner).

After merge, fast-forward the primary checkout again. Check the worktree for
uncommitted, untracked and ignored files before removing it. Preserve local
data. Remove only the finished worktree and its merged local branch. Do not
run blanket worktree pruning or clean ignored files in the primary checkout.

## Build, test, and development commands

Use `README.md` for local setup and `docs/ci-cd.md` for PR checks.
Update the relevant instructions when commands or prerequisites change.

## Coding style and naming conventions

Follow the selected language's standard conventions and use consistent
indentation within each file. Add formatter or linter configuration when
the implementation establishes a toolchain.

Use descriptive names that explain purpose. Keep Markdown headings
hierarchical, examples executable, and documentation concise. Avoid adding
abstractions or dependencies without a concrete need.

## Testing guidelines

Use the existing test suites in `backend/tests` and `frontend/tests`. The
local PR check requires 80% coverage of changed executable lines.

Test observable behavior, failure cases, and boundary conditions. Add a
regression test for bug fixes. Name tests after the behavior they verify
and follow the framework's discovery conventions.

## Commit and pull request guidelines

Write PR titles and descriptions in Russian and commit messages in English.

Before pushing a PR commit or opening a PR (including a draft), run the primary checkout's
`run-local-pr.ps1` from a clean checkout of the exact PR commit. Use the command
under [Local PR checks](docs/ci-cd.md#локальные-проверки-перед-pr). The runner
invokes `act` with `--rm`. If the commit changes, rerun it before pushing. If
the runner fails or is unavailable, report the blocker and do not open or
update the PR. A direct run of lint and tests does not replace this check.

For source changes, also run the separate SonarCloud preflight if the local
script and encrypted token are configured. Analyze the exact commit in the
separate local-checks project, never the main project or the live PR analysis.
Fix findings in new code before pushing. If preflight is unavailable, say so;
it does not replace the required GitHub Actions Quality Gate.

Use concise, imperative commit subjects,
for example, `Add initial project setup`. Keep each commit focused.

Pull requests must explain the change, its purpose, and validation performed.
Link relevant issues and include screenshots for visible interface changes.
Call out setup changes and any checks that could not be run.

## Security and configuration

Keep credentials and local environment files out of version control. Provide
sanitized configuration examples and document required environment variables
when configuration is introduced.
