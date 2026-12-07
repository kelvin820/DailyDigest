# Public reader experience — 2026-12-07

Implemented on `codex/reader-accounts`, together with the internal account test.
Do not promote this branch merely because the reader-facing layout is ready.
Public accounts and paid checkout remain off; the owner postponed public launch
and chose not to publish any contact email yet.

## Preview rollout

Latest visual/copy revision: `1182fbc` removes the repeated page byline and
matches newspaper typography; `80ad3ca` rewrites About around the student's
daily reading habit and connection to current events. The combined Preview is
READY at `https://daily-digest-r9jmvu6j2-ckm13.vercel.app`, with its two exact
callback entries installed in Supabase. Build/type checking, changed-file lint
and the isolated desktop/mobile site checks passed; the deployed About page was
also inspected in the browser. No new real emails were sent for these revisions.
Public deployment was not promoted, account activation remains internal-only,
and the previously observed real-email rate-limit/acceptance limitation remains.

Source commit `83e8640` is READY at
`https://daily-digest-251gdzgiw-ckm13.vercel.app`
(`dpl_21edbQrVzigPXL29agXqUibXBcoW`). Only this deployment enables accounts,
restricted to the owner's internal test address. Its exact `/auth/callback`
and `/auth/callback?next=**` entries were added in Supabase; older/public entries
remain intact. Browser checks confirmed the reader navigation, collapsed
management entry, locked editor screen, disclaimer, account page and login brand.
Real email-link completion still requires the owner. Do not announce real
sign-in acceptance or cross-device acceptance based on the mock test.
One resend attempt from the new Preview returned Auth HTTP 429 and the UI
displayed the send-rate-limit message. It did not produce a newly accepted email
request. No automatic retry loop or rate-limit relaxation was performed. The
original accepted email belongs to the earlier `qxxv8ppcg` Preview. Actual sign-in
on the new Preview remains pending after the sending limit clears.

Preview uses the connected Supabase for reading/auth but does not provision
production-only model/editor secrets. The production editorial password and
generation configuration are not copied into Preview. Editor authentication was
verified locally with synthetic credentials; this is not a production publication test.

The final inspection found that the public domain had moved independently from
`dpl_125GWCihKu7nAaabQq7KYNR38Nc8` to
`dpl_HCznS5aiEXgsr3KW35nWam7y98o3`
(`daily-digest-7pwy694e6-ckm13.vercel.app`). This work issued only a Preview
deployment, not a Production deploy or promotion. Do not report the public
deployment as unchanged, infer who performed that separate release, or roll it
back. Its contents were not part of this branch's acceptance checks.
The public `/login` request still returned a `NEXT_REDIRECT` to `/` (307), with
no email form; the internal account Preview was not promoted there.

## Product and entry points

- Product name: **Daily Digest by DayDay** in browser titles and share labels.
  Per the owner's visual correction, page headings omit the repeated by DayDay
  attribution; the publisher logo remains in the footer. Information pages have
  one heading rather than a duplicate product line above the page title. About,
  login/account and the empty-issue heading use the existing elementary Playfair
  masthead face, capitalization and proportions through `.site-wordmark`.
  The newspaper masthead remains unchanged. About's source/creation paragraph
  uses the owner's supplied wording verbatim.
- About is centered on the product purpose: daily English reading for students,
  connection to current events, three levels for the same topics, and vocabulary,
  comprehension, listening, print and reading-history tools that support practice.
  AI is mentioned in the final source/creation disclosure, not used as the lead
  selling point. The About page no longer leads into unfinished account/payment
  plans; current account availability remains explained on the account/legal pages.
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
