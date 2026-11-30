# Order lifecycle

Use the 2026-11-18 requirements in ../portal-design/backend-spec.md. Portal owns catalog, prices and order status. The assigned manager verifies availability before confirmation and records payment and dispatch. Submission does not reserve stock. Show one chat entry per status and a distinct manual entry for documents sent by email.

Reuse Medusa catalog editing, current admission and order ownership checks, original prices and the company lock. Existing confirmed rows are valid orders. Keep audit attribution after reassignment.

## Open questions

General chat layout, attachments, document contents and partial payments remain open. The backend exposes messages by order so the eventual chat can include them in either layout.
