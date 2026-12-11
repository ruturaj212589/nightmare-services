# Verification

| Check | Result |
| --- | --- |
| TypeScript and ESLint | Passed |
| Next.js production build | Passed with webpack |
| Playwright storefront | 8 passed at 1440 × 1000 and 390 × 844 |
| Embedded PostgreSQL | 6 passed with all migrations and explicit Data API grants |
| Hosted Supabase Auth, Storage and Realtime | Requires a configured project |
| Actual Razorpay test QR, signed callback and sandbox refund | Requires enabled test merchant access |
| Artwork | Seven current text-only examples with official listing sources. |

The browser suite exercised the text-only catalog, floating offers and Discord link, live search and category filtering, example purchase restrictions, protected entry points, cloud gaming empty state, a policy page, and bag quantity persistence with a local test fixture. The PostgreSQL suite covered anonymous catalog access, role and record isolation, server pricing, stock, coupon reuse, payment replay, booking overlaps and editing, ticket access, username privacy and customer suspension.

## Public reference review

The reference homepage, a standard game listing, a cloud gaming listing, the slot booking page, the empty bag, and the legal footer pages were inspected. Contact and Rewards displayed a sign-in screen. Merchant checkout and signed-in reference pages were outside the public review.

The implementation preserves the reference’s order of navigation, centered search, category bar, browse-first grid, benefits, platforms, FAQ, community and footer. It uses an independent navy and periwinkle identity, revised pill shapes, and its own copy. Availability and prices reflect the project’s own catalog. Commercial entries stay text-only until licensed artwork is supplied.

## Captures

- Desktop: [reference](reference-desktop.jpg) · [Nightmare Services](nightmare-desktop.jpg) · [comparison](compare-desktop.jpg)
- Mobile: [reference](reference-mobile.jpg) · [Nightmare Services](nightmare-mobile.jpg) · [comparison](compare-mobile.jpg)

The comparisons show the public reference on the left and the local implementation on the right. Run `node scripts/compare-screenshots.mjs` after refreshing the captures.
