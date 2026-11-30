# Customer catalog

Follow `../portal-design/backend-spec.md`. Administrators manage products and prices in Medusa. Approved customers read the portal catalog using their session or bearer token. Use the same base RUB price validation for the catalog and order snapshots. Expose only published products. A variant without a usable base price has a null price and cannot be ordered.

Portal staff use a read-only catalog route to select variants for proposals. Keep the existing order authorization and administrator-only product management.

## Open questions

Attachment policy remains in `../company-chat/INSTRUCTIONS.md`. Catalog presentation belongs to the client interface.
