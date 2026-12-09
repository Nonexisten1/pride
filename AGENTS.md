# Repository Guidelines

## Project structure and module organization

This workspace currently has no source code, tests, assets, package manifest,
or Git metadata. Treat it as a starting point; no application architecture
has been established.

When adding the first implementation, group files by responsibility. Use
`src/`, `tests/`, and `assets/` if they suit the chosen stack, and document
actual paths in a root `README.md`. Create directories only when needed.

## Build, test, and development commands

No build, test, or local development commands are configured yet. Do not
assume `npm test`, `make build`, or another stack-specific command works.

When introducing tooling, document prerequisite versions, installation,
local startup, build, and test commands in `README.md`. Keep commands
reproducible from the repository root and commit required configuration.

## Coding style and naming conventions

Follow the selected language's standard conventions and use consistent
indentation within each file. Add formatter or linter configuration when
the implementation establishes a toolchain.

Use descriptive names that explain purpose. Keep Markdown headings
hierarchical, examples executable, and documentation concise. Avoid adding
abstractions or dependencies without a concrete need.

## Testing guidelines

No testing framework or coverage threshold is configured. Choose a framework
appropriate to the first implementation and document how to run it.

Test observable behavior, failure cases, and boundary conditions. Add a
regression test for bug fixes. Name tests after the behavior they verify
and follow the framework's discovery conventions.

## Commit and pull request guidelines

Write PR titles and descriptions in Russian and commit messages in English.

Before opening or updating a PR, including a draft, run the primary checkout's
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

There is no Git history here from which to infer commit conventions. When
version control is initialized, use concise, imperative commit subjects,
for example, `Add initial project setup`. Keep each commit focused.

Pull requests must explain the change, its purpose, and validation performed.
Link relevant issues and include screenshots for visible interface changes.
Call out setup changes and any checks that could not be run.

## Security and configuration

Keep credentials and local environment files out of version control. Provide
sanitized configuration examples and document required environment variables
when configuration is introduced.
