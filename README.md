# Nightmare Services

A Next.js marketplace for browsing games and authorized digital services. The local preview loads a read-only catalog of examples from `data/artwork.json`. Connecting Supabase switches the catalog, listings, settings, checkout and private pages to database-backed data.

## Start the storefront

1. Use Node.js 24 and run `npm ci`.
2. Run `npm run dev` and open http://localhost:3000. Without environment settings, the preview supports browse, search, filtering, pagination and product details. Catalog examples cannot be ordered.
3. For local database and account services, install the [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), start Docker, then run `supabase start` from this directory. To recreate a disposable local database and load the examples, run `supabase db reset`. For a hosted project, link an existing project and run `supabase db push`. The seed is optional. For a first-time hosted installation without the CLI, run [the complete SQL installer](supabase/install.sql) once in the project SQL Editor. The installer and CLI migration push are alternative first-time setup methods.
4. Copy `.env.example` to `.env.local`. Set the project URL, publishable key and server-only service role key. Set `NEXT_PUBLIC_APP_URL` to the exact browser origin. Restart the app after changing variables.
5. Register and verify your initial administrative account normally. In the project SQL editor, look up the account in `auth.users`, verify its UUID, then run `update public.profiles set role = 'super_admin' where id = '<verified-user-uuid>';`. Further role assignments are managed in the admin panel. There is no default administrative login.
6. Configure Supabase Auth email, the production site URL, and the exact `/auth/callback` return URL. For Google sign-in configure Google OAuth in Supabase and add the provider callback URL to the Google OAuth client. Leave Google disabled until its credentials are ready.

The example list is supplied as development data. To regenerate SQL after editing the artwork manifest, run `node scripts/make-seed.mjs`. The seed confirms no stock, pricing, rental permission or release information.

## Storefront and dashboard upgrade

For an existing installation, run [the storefront upgrade](supabase/upgrade-storefront.sql) once in Supabase SQL Editor or apply the new CLI migrations. It adds usernames, private picture uploads, customer suspension and editable unreserved cloud slots. It also adds the current browse-only examples, unpublishes the previous sample catalog, and sets the Discord invite.

Run [the administrator grant](supabase/grant-marketplace-admin.sql) as a project owner after replacing the example email with your verified account email. The query returns the resulting role and suspension status. Administrator access includes customer suspension and restoration. Staff role assignments require an existing super administrator.

## Authorized artwork

See [ARTWORK.md](ARTWORK.md) for title-level sources, reuse decisions and asset checksums. The browser links [artwork credits](public/art/credits.txt) in the footer. The current examples are text-only. Upload original or licensed images through the product editor when they are available.

The admin product editor can preview uploads and remote URLs, normalize approved JPEG/PNG/WebP/AVIF/GIF files into WebP, store them in Supabase, replace cover and banner images or add gallery entries. URL imports accept configured HTTPS publisher/CDN hosts, reject redirects and cap decoded image dimensions and input size. Set `ARTWORK_IMPORT_HOSTS` to specific trusted publisher media domains when needed. Record publication, local storage and transformation permissions with the asset. Steam search and App ID lookup fill draft metadata and surface source URLs. Publication requires an explicit authorization record. Keep confidential authorization paperwork in your organization’s approved records and enter a reference to it in the listing editor.

Use Storage URLs under the application's own catalog bucket for remotely hosted site logo and favicon images. The development seed uses bundled local paths.

## Payment sandbox

### Automatic access delivery

The product editor creates games and the Special offers tab creates homepage promotions. For a product that you are authorized to distribute, add a separate access pair for each unit in the product editor, then enable **Deliver stored access after verified payment**. Each pair is encrypted and reserved for one order during checkout. The signed Razorpay webhook assigns it only after merchant payment verification; the buyer then sees it on their order page. Set plan stock to match the number of available pairs.
In the admin panel, open **Special offers** to edit homepage promotions. Open **Products**, select a game, then use **Game account login details** to add its per-purchase account details. The numeric Steam App ID near the product title is game metadata, not a login username.

Apply `supabase/migrations/202612130001_auto_delivery.sql` to existing hosted databases. Set `FULFILLMENT_ENCRYPTION_KEY` to 64 random hexadecimal characters and keep the same value on every deployment. To email access details, configure `RESEND_API_KEY` and a verified `FULFILLMENT_FROM_EMAIL` sender. The webhook returns a retryable error if configured email delivery fails. Without those email settings, buyers can view delivered access on the order page, but no email is sent. Test a one-unit purchase using Razorpay test mode before enabling live payments. Never store the encryption key in Git or change it after storing access pairs.

Enable Razorpay QR Code access on an authorized merchant test account. Configure the test key ID, test key secret and webhook signing secret. Register `/api/webhooks/razorpay` for `qr_code.credited` on a reachable HTTPS deployment. Enable checkout from the super administrator’s Payments screen. Use the merchant sandbox and a separately approved test listing. Provider QR availability varies by merchant account. The public catalog examples remain unavailable.

Checkout recomputes prices and discounts in the database and reserves inventory in the same transaction. The gateway verifies the signed event, order, QR, currency, and amount before marking an order paid. UTRs only enter the verification queue. Merchant refunds are recorded after an existing provider refund is confirmed. Verify QR image host and callback behavior against your account during merchant onboarding. Keep `PAYMENT_MODE=test` and `ALLOW_LIVE_PAYMENTS=false` while testing.

Enable secure reservation expiry by configuring an authenticated HTTPS scheduler to call `GET /api/jobs/expire` with `Authorization: Bearer <CRON_SECRET>` at five-minute intervals. Checkout also releases expired pending orders opportunistically. Review merchant events that arrive after cancellation and reconcile them against provider records.

## Deploy and test

Use Vercel’s Next.js preset and Node.js 24. Configure environment variables in the Vercel project, apply Supabase migrations, then test with a private preview before opening the storefront. Update the Supabase allowed redirects, check Google and email delivery, validate UPI sandbox payments through the webhook, and publish only listings backed by documented provider authorization. The legal pages are draft templates for review before launch.

- `npm run lint`, `npm run typecheck`, and `npm run build` verify the source and production bundle.
- `node --test tests/database.test.mjs` runs the actual migrations and transactional role/order tests in embedded PostgreSQL. It stubs the platform Auth and Storage schemas so it can run without credentials.
- `npm test` runs the browser suite at two viewport sizes. It uses Microsoft Edge if installed on Windows. Elsewhere run `npx playwright install chromium` first.
- Enable real Supabase email and Google OAuth, a private HTTPS callback, approved assets and Razorpay test credentials for provider-level verification.

