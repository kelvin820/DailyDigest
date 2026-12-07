# Reader accounts and seven-day access

## Status
Latest authorization, 2026-12-07: the owner requested deploying the reader-site
revision to Production and using the public hostname for private-email and
two-device acceptance, because Preview requires Vercel login. This supersedes
the earlier Preview-only operating restriction below. Set the same private
`READER_AUTH_TEST_EMAIL` restriction before enabling accounts on the authorized
production release. Public registration and payments remain deferred. Follow
[the acceptance plan](READER_ACCOUNT_ACCEPTANCE.md); record actual release and
manual test results separately from this authorization.

Restricted Production test is now READY at
`https://daily-digest-wine-two.vercel.app/login`, release source `cf41463`.
Only the owner-supplied private test email is allowed. See the
[release record](PUBLIC_SITE_RELEASE.md) for deployment IDs and checks.
Real sign-in and two-device acceptance on this hostname remain pending for the
owner; public registration and payments are not enabled. The remaining rollout
records below are historical and do not override this current release status.

Production Supabase tables/RLS/RPC were installed on 2026-12-06 in
`supabase-dayday-dailidigest` (`oaeihtxvtljnpzuxqtvc`). The dashboard verified
both reader tables, two own-user SELECT policies, RLS enabled, authenticated
INSERT/entitlement UPDATE/RPC execution denied, and service-role RPC execution allowed.
The production Site URL is now `https://daily-digest-wine-two.vercel.app`.
Allowed callbacks are its exact `/auth/callback` and `/auth/callback?next=**`.
No issue content or PDF was regenerated or republished.

Source commit `dab1daf` passed 196 unit tests, the isolated two-device browser/API
flow (including quizzes, consented guest import and recent views), and PostgreSQL
RLS/RPC checks. Vercel preview `dpl_7NtyEm9VF96Eq6zpYPavWdgHWEYW` is READY
at `https://daily-digest-eeznbpu8q-ckm13.vercel.app`, protected by Vercel login.
The public domain remained on `dpl_125GWCihKu7nAaabQq7KYNR38Nc8`.

Custom SMTP is OFF. The owner confirmed there is no existing email service or
custom domain, and requested help setting up sending. Marketplace discovery
returned Resend; its Free plan requires an owned, verified domain. No email
integration, paid plan or domain purchase has been provisioned yet. The owner
explicitly deferred domain purchase on 2026-12-06 and asked to finish other
work first. Resend still requires a domain; the owner has not selected Gmail
as an alternative. Do not purchase a domain, provision Resend, switch to Gmail,
or ask for the domain decision again unless the owner resumes it.

On 2026-12-07 the owner authorized an internal email test using their own address.
The dashboard confirms that address is the Supabase organization's owner, so it
is eligible for default SMTP delivery. This does not configure Gmail as a sender.
`READER_AUTH_TEST_EMAIL` restricts both sending and verified reader sessions to
one server-configured address; other addresses never reach the email provider.
Use it only with `READER_ACCOUNTS_ENABLED=true` on an isolated Preview deployment.
Keep Production unchanged, and allow only the exact Preview callback hostname
in Supabase. The unique Vercel deployment URL supplies the callback origin when
APP_URL is absent, preventing Next's internal localhost URL from leaking into redirects.
198 unit tests, build/type checking, lint, the complete isolated browser/API flow,
and an additional restricted-email browser flow passed before the real test.
Code commit `f3f0456` is deployed to the internal test Preview
`https://daily-digest-qxxv8ppcg-ckm13.vercel.app`
(`dpl_DFV8q58ytVs3NTJRrZ3ngrwF2Fiv`, READY). Its per-deployment overrides enable
accounts and restrict them to the owner's test address; Production variables
were not changed. The exact Preview `/auth/callback` and
`/auth/callback?next=**` entries were added in Supabase, preserving both public
entries. One real email login request was accepted and the browser reached
`/login?sent=1`. Receipt and clicking the link remain for the owner to confirm;
do not describe the real sign-in or cross-device sync as accepted yet.
After the send, the public domain was verified unchanged on
`dpl_125GWCihKu7nAaabQq7KYNR38Nc8`. Do not promote this test Preview.

`READER_ACCOUNTS_ENABLED` defaults to false. Do not switch Production on until the additive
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
- Internal email restriction: node scripts/qa-reader-accounts.mjs --test-only.
  Uses synthetic addresses and verifies rejection before sending, existing-session
  denial, permitted PKCE login and cloud sync. No external emails or production writes.
- Reports/screenshots: output/accounts-qa/. A real Supabase email test remains separate.

## Known limits / next work
- Production schema/RLS and return URLs are installed and verified; actual email
  delivery remains unverified while domain purchase is deferred and the sending
  method remains undecided. Keep the
  production flag off. Public registration, cloud sign-in acceptance and paid
  checkout must not be claimed as active.
- Billing, account deletion/export and subscription management are not implemented.
- Last change wins for the same individual card/review/quiz item; unrelated items
  merge. A reader's client clock is not a payment or authorization signal.
- Clearing browser data before offline changes sync can discard those pending changes.
- Account caches remain in that browser under separate UUID keys after sign-out;
  another account is never shown/uploaded those records. A future shared-device
  cleanup option should warn about unsynced changes before deleting local data.
