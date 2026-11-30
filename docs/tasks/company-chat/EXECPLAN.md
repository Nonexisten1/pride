# Add private company chat

## Purpose / Big Picture

An approved customer and their assigned manager exchange messages before and after orders. Both see system notices in the same feed, may filter by order, and retain conversation history after reassignment.

## Progress

- [x] Read chat requirements and prior backend contracts.
- [x] Add the migration, endpoints and real HTTP acceptance. Apply migration twice.
- [x] Verify the compiled application and document the API.
- [x] Reproduce missing upload and download routes in the HTTP test.
- [x] Add nullable attachment columns and scoped upload and download routes.
- [x] Apply the migration twice and verify the compiled server.
- [x] Reproduce rejection of a valid JPEG on the previous server.
- [x] Validate JPEG and PNG uploads and return their media types through the existing routes.
- [x] Verify both image formats, file limits, unchanged downloads, and cross-company access on the compiled server.

## Context and Orientation

The admission module stores companies and orders. Existing events derive from dates on portal_order_request. The company lock serializes manager reassignment with actions. The existing Node 24 and Bun packages run locally on Windows against PostgreSQL and Dragonfly.

## Plan of Work

Store text messages with company, optional order, author and client retry UUID. Validate authors and order ownership on the server. Add customer /portal/chat and manager /admin/portal/companies/:id/chat GET/POST routes. Combine text and status/document notices in one scoped chronological feed, querying in PostgreSQL. Preserve the existing order-notice endpoint. Keep reads and writes private.

Add GET and POST at the `attachments` subpath of each chat route. POST stores a PDF, its name, decoded size and optional caption in one message using the existing sender-scoped lock and retry key. GET takes `message_id`, resolves the caller's company before fetching the bytes and sends a downloadable response. Feed entries contain metadata only.

## Concrete Steps

Extend the HTTP integration test, generate an additive admission migration with db:generate admission, inspect and apply it, and run test, typecheck and build. Start compiled server and run test:admission and test:smoke.

## Validation and Acceptance

Exercise two-way text, no order and linked order, system entries, retry deduplication, invalid input, unauthorized/foreign access, manager reassignment and filtered pagination. Use synthetic records only.

For attachments, verify exact bytes, forced download, no-store, maximum size and file signature checks, metadata-only feeds, identical and conflicting retries, foreign files and reassignment.

## Idempotence and Recovery

Use a unique sender-scoped retry key, serialized for the company. A repeated payload returns its first message, and changed content with the same key conflicts. No changes to stored orders or notices.

## Surprises & Discoveries

Order notices are derived rather than separately written. The combined feed preserves existing identifiers and uses server-authored notice text.

## Decision Log

Use a single company feed with optional order context so questions before an order work. No active administrator participant. For local verification allow one PDF per message up to 1 MiB. Separate attachment routes keep the existing text body limit. Store bounded bytes in the same database row for atomic retry and visibility.

The image stage reuses the same routes, storage and retry semantics. Keep the 1 MiB local limit and cap JPEG and PNG at 4096 pixels per side. Validate the filename extension against file structure and derive the type from the validated filename. Existing PDFs already have validated names. The existing download disposition stays attachment and the feed sends metadata only.

## Outcomes & Retrospective

The migration applied and ran again without pending changes. Type checking, 17 standalone tests and the production build passed. The compiled server passed both HTTP suites, including chat isolation between approved companies, message retries, and manager reassignment.

The attachment migration added three nullable fields and the repeat reported an up-to-date database. Type checking, 17 standalone tests, the build, and both HTTP suites passed. The attachment scenario covered both senders, unchanged download bytes, rejected invalid uploads, retry conflicts, company isolation and access after reassignment.

The image extension passed type checking, 17 standalone tests, the build and both HTTP suites. Acceptance covered both formats, the exact 1 MiB boundary, declared dimensions, unchanged download bytes, order filtering, retry conflicts, reassignment and cross-company denial. Existing rows and routes required no migration.

## Artifacts and Notes

[API.md](API.md) describes the read and write routes.

## Interfaces and Dependencies

Use Medusa service CRUD, existing authorization helpers and the existing PostgreSQL connection. No new package.
