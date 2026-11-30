# Work journal

- 2026-11-18: Started private company text chat with optional order context and existing order notices, following the current specification.
- 2026-11-18: Reproduced missing chat route, implemented private text and unified notice feed, generated additive migration and passed typecheck. Independent review found no blockers. Added explicit cross-company order denial to HTTP acceptance.
- 2026-11-18: Applied the migration twice, passed 17 standalone tests and the build, then verified admission, chat and catalog smoke scenarios against the compiled server.
- 2026-11-18: Started local PDF attachments with a 1 MiB limit and private downloads. Production file policy remains open.
- 2026-11-18: The previous compiled server returned 413 for the attachment request under its generic 16 KiB limit. Added a bounded attachment route and private download flow.
- 2026-11-18: Applied the additive attachment migration and confirmed the repeat was a no-op. Type checking, 17 standalone tests, build and both HTTP suites passed on the rebuilt local server.
- 2026-11-18: Recorded the agreed JPEG and PNG extension and HTTP acceptance criteria for the next attachment stage.
- 2026-11-18: Started implementing JPEG and PNG on the existing HTTP routes with local limits of 1 MiB and 4096 pixels per side.
- 2026-11-18: Restarted local Docker services and reproduced HTTP 400 for valid JPEG on the previous build. Added structure and dimension checks and format-aware downloads.
- 2026-11-18: Review, type checking, 17 standalone tests, build and both HTTP suites passed, including PNG at the exact byte limit and JPEG access after reassignment. Left the compiled server running locally.
