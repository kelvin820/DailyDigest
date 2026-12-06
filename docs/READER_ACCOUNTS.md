# Reader accounts and seven-day access

## Status
Implemented on `codex/reader-accounts`; not enabled in the public deployment yet.
`READER_ACCOUNTS_ENABLED` defaults to false. Do not switch it on until the additive
migration, production Auth return URL, email provider and a real email sign-in have
been verified. Test reports are in `output/accounts-qa/`. Never describe the isolated
Auth mock as a delivered production email or an actual paid subscription.

## Product contract
- Guest: latest available published issue; one local browser reader.
- Free registered account: today plus the preceding six calendar dates in Asia/Taipei.
  If publication is stale, the latest available issue remains accessible.
- Active paid entitlement: every published issue. Canceled/expired access falls back
  to free. Admin membership retains access. There is no checkout or real billing yet.
- Email magic link creates the free account in Supabase Auth. No password is stored
  by this application. PKCE callback returns to the configured APP_URL, not an
  internal Next server URL. HTTP-only session cookies refresh through proxy.
- Viewed issues/articles, reading completions/streaks, saved vocabulary, spaced review,
  preferred level and quiz results sync. Guest data is imported only with explicit
  consent on /account. No automatic merge from a shared browser.
- Legacy profile keys stay intact. Only the previously selected local profile is
  shown/imported; the three-person selector has been removed.

## Authorization boundaries
Raw release caching remains independent of the user. Per-request access checks run
outside that cache for HTML, issue JSON, quizzes, recommendations, issue PDFs and
weekly vocabulary PDFs. Weekly downloads check every included issue date.
Released editorial PDF links also require reader access (or a valid editor session).
Static historical PDFs are rewritten by proxy to a private no-store handler; drafts
require editor authorization. Historic review detail/benchmark routes require editor
authorization when accounts are enabled. Existing downloaded copies cannot be revoked.
RLS also restricts legacy PostgREST/storage readers by date.

Only trusted server writes can alter reader_entitlements. Client metadata never
confers paid membership. No client insert/update/delete policies exist for the
entitlements or sync tables; own-user SELECT is allowed. Sync writes use a
service-only RPC after verification of the cookie session, origin, owner UUID,
schema, batch size and value limits.

## Data and offline merging
`reader_records` is a per-user, per-item store. Operations have an operation UUID,
timestamp and a nullable value (retained deletion tombstone). PostgreSQL compares
timestamp plus UUID atomically. Different records merge independently, preventing
one device from replacing another device's entire learning document.
Local browser keys are scoped to the verified account UUID. Durable pending changes
use one localStorage key per operation, so concurrent tabs do not replace one array.
Acknowledgements remove only older/equal operations for the accepted item.
A request is bound to its verified owner; it cannot upload Alice's queue into Bob.
Remote materialization does not generate new operations or a polling loop.
Sync runs after local changes, focus/online events and periodic retries. Failures
leave pending data on the device. Guest reads never request Auth or write cloud rows.

## Production activation
1. Confirm the intended Supabase resource; use the complete DAILY_DIGEST-prefixed
   URL/public key/service key set. Never mix keys with the older resource.
2. Apply only `supabase/migrations/202612060001_reader_accounts.sql` to the existing DB,
   inside a transaction. Do not rerun empty-project initialization.
   Authenticated editor UI: /editor/accounts → install.
3. In Supabase Auth, keep email confirmation enabled and allow new accounts.
   Set Site URL to the public APP_URL and allow its exact /auth/callback URL
   (including a safe path/query wildcard only where required by provider matching).
   Keep default PKCE magic-link template or a token-hash email link to /auth/callback.
4. Configure production SMTP. Supabase's default SMTP is team-address-only and has
   very low rate limits; do not announce public registration until actual delivery
   to a non-team test address is verified. Do not disable verification to work around
   delivery failures. No SMTP credentials belong in repo or chat.
5. Deploy with flag off, inspect /editor/accounts status, verify schema/RLS, then enable
   READER_ACCOUNTS_ENABLED=true in the production release. Perform real sign-in,
   two-device sync, free/paid/expired checks before declaring activation complete.
6. Paid access can later be supplied by an idempotent verified payment webhook writing
   reader_entitlements. Prices/provider/checkout/subscription cancellation are pending;
   no client-side upgrade endpoint is provided.

## Validation
- Unit: node --import tsx --test tests/*.test.mjs tests/*.test.ts
- Build: node node_modules/next/dist/bin/next build --webpack (local junction setup).
- Browser/API: node scripts/qa-reader-accounts.mjs. Uses real local Next and Chrome
  with synthetic Auth/database endpoints; sends zero external emails.
- SQL: npm install --prefix output/accounts-sql-runtime --no-audit --no-fund @electric-sql/pglite
  then node scripts/qa-reader-accounts-sql.mjs. Runs the actual migration, RLS and RPC
  in isolated PostgreSQL WASM; does not use production credentials.
- Reports/screenshots: output/accounts-qa/. A real Supabase email test remains separate.

## Known limits / next work
- Actual SMTP/redirect settings and schema installation need authenticated Supabase
  dashboard/editor access. Until verified, keep the production flag off.
- Billing, account deletion/export and subscription management are not implemented.
- Last change wins for the same individual card/review/quiz item; unrelated items
  merge. A reader's client clock is not a payment or authorization signal.
- Clearing browser data before offline changes sync can discard those pending changes.
- Account caches remain in that browser under separate UUID keys after sign-out;
  another account is never shown/uploaded those records. A future shared-device
  cleanup option should warn about unsynced changes before deleting local data.
