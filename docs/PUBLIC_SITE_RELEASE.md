# Public reader experience — 2026-12-07

Implemented on `codex/reader-accounts`, together with the internal account test.
Do not promote this branch merely because the reader-facing layout is ready.
Public accounts and paid checkout remain off; the owner postponed public launch
and chose not to publish any contact email yet.

## Product and entry points

- Product name: **Daily Digest by DayDay**. Login/account show Daily Digest as
  the primary heading and by DayDay as a smaller publisher attribution. Browser
  titles and share labels use the same product name. The newspaper masthead
  remains DAILY DIGEST without an extra byline.
- Top reader navigation: issue calendar, reading records/account, about.
  There are no editor/review/admin links in that navigation or the empty-issue CTA.
- Editorial access: bookmark `/editor`, or expand **網站管理** in the footer,
  then **進入編輯室**. Unlock with the existing editorial management password.
  The editor page links to the review area. Reader login grants no editorial rights.
- `/review`, packet review and benchmark review enforce the editorial cookie
  before rendering, including when READER_ACCOUNTS_ENABLED is false. Only explicit
  offline demo mode retains fixture review access. This is actual authorization,
  not protection by hiding a link.
- Footer is transparent with a thin rule, a publisher logo, reader storage status
  where relevant, information links and a collapsed management entry. No solid banner.

## Reader information

Pages `/about`, `/disclaimer`, `/privacy`, `/terms` explain learning adaptation,
AI limitations and concept illustrations, news sources and dates, reading tiers,
local versus account storage, cookies, vendors, shared-device caches and current
test/payment limits. They do not promise individual manual review, factual
perfection, blanket third-party copyright permissions or legal compliance.

The owner's personal test address is not published. While testing, corrections
and privacy requests use the existing test-invitation contact channel. A public
contact and operational privacy request process must be supplied before launch.

Admin/editor/review/login/account metadata disallow indexing. robots.txt excludes
administrative/account/API routes and disallows all crawling of Vercel Previews.
These indexing hints do not replace access checks or Vercel Deployment Protection.

## Verification

- 198 existing unit tests, Next production build/type checking and changed-file lint.
- `node scripts/qa-reader-accounts.mjs --site-only`: accounts disabled, reader-only
  navigation, collapsed management entry, anonymous review redirects, authorized
  editor review access, all four information pages, desktop/mobile overflow and
  screenshots. Uses synthetic data, no external email, no production writes.
- `node scripts/qa-reader-accounts.mjs --test-only`: synthetic allowed email and
  PKCE login, non-test address/session rejection, HTTP-only cookie and sync.
- Artifacts: `output/accounts-qa/site-report.json`, `test-only-report.json`,
  `site-*-390.png`, `site-*-1280.png`. These fixtures are not actual publications.
- Historical `qa-live-review.mjs` expects anonymous public draft links and is no
  longer an acceptance test for the current private editorial design. Do not
  weaken the review guard to make that historical script pass.

## Before public launch

Finish real email receipt/sign-in and two-device sync verification, settle the
domain and public email sending service, supply a public support/privacy contact,
and review the information pages for the actual operating arrangements. Account
export/deletion and cloud retention are not yet self-service. Paid subscription
pricing, payment, cancellation and refund terms remain unimplemented. None of
these are implied by a Preview deployment or by publishing information pages.

No historical articles, illustrations, quizzes, PDFs or publication schedules
are regenerated or changed by this reader-interface work.
