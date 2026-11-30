# Refresh the Pride homepage from Figma

This ExecPlan records scope, progress, and verification.

## Purpose

Bring the storefront homepage in line with the current Figma frame. Visitors can switch between the three product banners and still reach the catalog and the application form.

## Progress

- [x] Identify the homepage frame and inspect all three banner variants.
- [x] Implement the homepage and export its artwork.
- [x] Check desktop and mobile rendering, navigation, and catalog isolation.

## Discoveries

The Figma frame moves the product lines into the top banner and places articles before contacts. The catalog and homepage share a wrapper in frontend/src/app/pride-site.tsx.

## Decisions

Apply shared-wrapper presentation through a homepage-only class and preserve the catalog branch. Keep the embedded map and existing links. Use locally exported images and SVGs.

## Implementation and validation

Update frontend/src/app/page.tsx, home.css and the homepage branch of pride-site.tsx. Add an interactive banner with previous/next buttons, starting on Pride Spa. From frontend run the type checker and compare the page against Figma at desktop width. Exercise both buttons at desktop and mobile widths, check for horizontal overflow, and verify that /products still displays its existing header and footer.

## Outcomes

The desktop capture matches the new layout and banner crop. Playwright checked carousel navigation in both directions, keyboard activation, no horizontal overflow at 320 px, catalog and application link destinations, and the separate catalog wrapper. TypeScript and whitespace checks passed. The map embed remains present. Map tiles were absent from the automated capture.
