# Company chat

Follow portal-design/INSTRUCTIONS.md and backend-spec.md. Provide one private conversation per approved company, with an optional order filter. The client and currently assigned manager read and write, and reassignment preserves history and authors. Include existing status and document notices in the conversation. Work locally on Windows with the existing Medusa, PostgreSQL and Dragonfly stack.

Accept one PDF, JPEG or PNG up to 1 MiB with an optional caption and order. The local image limit is 4096 pixels per side. Check the file structure against the filename before storing it with the message in PostgreSQL. Keep file bytes out of the feed and require authorization for each download. Follow the image acceptance criteria in `../portal-design/backend-spec.md`.

## Open questions

Production limits, retention, storage and scanning remain open. The client UI can choose how to present the feed. The administrator assigns managers and does not participate in conversations.
