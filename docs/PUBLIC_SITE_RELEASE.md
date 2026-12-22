# Publication incident release — 2026-12-22

`main@9e20c68` is live on READY `dpl_DuXLbPbSMkHfLiBDXUYRRgGn3rN2`. Off-day stock preparation is permitted while publication gates remain; preparation failures are preserved as failed steps. Monitoring and watchdog retain the last due issue across rest days. 251 unit tests, scoped lint, types, build and isolated HTTP checks passed. Production reader is HTTP 200, monitor correctly remains HTTP 503 with `MODEL_HTTP_403` for the unresolved missing issue. December 14/17/20 retain that model error; NVIDIA access and real publication recovery remain pending. Existing PDF hash is unchanged. See [incident evidence and remaining action](INCIDENT_2026-12-22_PUBLICATION.md).

# Trial update — 2026-12-09

Owner-authorized trial cadence is every three days, next December 11 at noon Taipei, then December 14 and 17. The reader adds an initially collapsed Traditional Chinese translation between vocabulary and quiz, generated only on first request and cached by source text. Existing private Google/owner controls and deferred public signup/payment remain. See [implementation, release evidence and pending acceptance](TRIAL_CADENCE_TRANSLATION.md); this supersedes historical daily-publication wording below.

# Public reader experience — 2026-12-07

## Reader image latency release — 2026-12-08

Source `be11821` is live at https://dailydigest.win on READY `dpl_G5EGqqBzdXK3DQaETUjq2ymr6B66`. Public reader images now use the cached approved release for authorization, removing private asset/job lookups; lead-image priority, native lazy loading and responsive intrinsic sizing were added. Private preview/print paths and source image bytes are retained. 231 unit tests, scoped lint, production build, isolated HTTP/security checks and desktop/mobile browser checks passed. On the same four production images, MISS TTFB median was 2.52 s on the legacy path vs 1.16 s on the new one; HIT median was 0.053 s. This small sample is not a global or whole-page LCP guarantee. Existing PDF hash is unchanged; the final 15-minute error query returned zero records. See [image loading evidence](IMAGE_LOADING.md).

## Custom domain release — 2026-12-08

The production URL is now https://dailydigest.win . Cloudflare retains registration/DNS; Vercel serves HTTPS. The typo `dialydigest.win` and `www.dailydigest.win` redirect to the correct root with 308 and preserve paths/queries. Production `APP_URL`, Supabase Site URL/callback allowlist and the existing Google client's website origin were updated; the provider secret and Google-to-Supabase callback are unchanged. The real browser completed Google login on the new host, restored existing recent-reading records and showed account sync plus owner management access with the password gate retained.

Source `e55a7fb` preserves the latest publication-monitor work and is on main. Final READY deployment: `dpl_EQLaMUVjAJAwXimDPENQJD2bdbRx` (`daily-digest-29e2hv8by-ckm13.vercel.app`). 227 unit tests, production build, seven public HTTP/protection checks, real-browser redirects/login and the existing PDF hash comparison passed; the final deployment's 15-minute error query returned zero records. The old Vercel hostname remains available. Public signup/payment and two-device acceptance remain deferred/pending respectively. See [custom-domain evidence](CUSTOM_DOMAIN.md).

## Google private-test release — 2026-12-08

Google provider configuration and the single owner tester were verified in Supabase/Google dashboards after the owner completed credential entry. Production now has `GOOGLE_LOGIN_ENABLED=true`; the private reader allowlist and verified owner protections remain in place. Public signup and payment remain deferred. Release `4994f02` merges the latest production `dde1726`, preserving automatic publication changes. 224 unit tests and Vercel production build passed.

The verified staged Production `dpl_HzAfEoZFE3Y4sDahmZXBxQLVSQ5w` was promoted. The matching Git-main deployment `dpl_Bbb862wtdSkdqmNExjkSYHromwfW` is READY at the canonical public site (unique host `daily-digest-m1fq8hmjd-ckm13.vercel.app`). Six anonymous HTTP/page checks passed, with no public owner email or management entry; the final deployment's 15-minute error query returned zero records. The real browser reached Google's first-consent page using the expected client and basic profile/email scopes. Owner consent, completed callback, existing UUID retention and two-device acceptance remain pending; no real email was sent and no reader records were changed. See [Google login](GOOGLE_LOGIN.md). Earlier pending/off statements below are historical.

Implemented on `codex/reader-accounts`, together with the internal account test.
On 2026-12-07 the owner explicitly authorized deploying this reader-site revision
to Production for real-email and two-device testing, after Vercel protection
blocked easy Preview access. Keep accounts restricted to the existing private
test email; public registration, paid checkout and a public contact email remain
deferred. Production deployment and acceptance results must be recorded below;
authorization itself is not evidence of a successful release.

## Production release for private acceptance

Google login implementation is prepared in the next revision; see
[Google setup and acceptance](GOOGLE_LOGIN.md). Local unit/build/lint and the
synthetic Google PKCE/two-session flow passed. Supabase Google is still disabled
and the Google Cloud brand is awaiting the owner's policy confirmation. Do not
enable `GOOGLE_LOGIN_ENABLED` on the public site or claim real Google sign-in
acceptance before the provider/client setup is completed and tested.

The owner-only management revision `4584b0d` is now on main and Production.
It removes public management links and requires the configured verified owner
before interactive management access; see [owner access](EDITOR_OWNER_ACCESS.md).
The tested Production build `dpl_38Hr6nXKQz57bUkp64cq9daWjmE7` was promoted;
the final matching Git-main deployment is READY on the public hostname as
`dpl_EPpDtLhzhp2jS9oP6HZAHG18eQLj`
(`daily-digest-l50hbh7wa-ckm13.vercel.app`). Production has the owner's private
`EDITOR_OWNER_EMAIL` configured as a server-only Secret. This supersedes the
earlier public collapsed-footer entry.

209 unit tests, build/type checks, changed-file lint, owner-only/missing-owner
browser checks, public-site checks and reader sync passed. The API-only current
news workflow passed with synthetic external services, real Next/Workflow/PDF,
including automatic publication and independent weekly PDFs. The live public
site passed 18 anonymous navigation/page/API checks; its three 2026-12-07
edition payloads and junior color PDF hashes remain unchanged. Browser inspection
confirmed that the guest account page has no management link. A 10-minute error
query on the final deployment returned zero records. No real email or reader
data writes were performed by these checks. Actual owner sign-in remains a
manual acceptance step. One separate archive-editor PDF retry regression failed
its upload-count assertion; its failure is retained in the owner-access document
and is not counted as a passing full workflow test.

The owner's next About revision adds “每天四個故事，看懂天下事” immediately
after the opening introduction, followed by the four supplied editorial slots:
major news, surprising discoveries/animals/inventions, people/culture/life,
and a flexible final choice. This is reader-facing copy; it does not regenerate
content or change the selection pipeline. Source `e888f7f` preserves the newer
released quiz repair `3cc63ed` and is on GitHub main. The staged Production build
`dpl_DRWzMjVYbT5AaEdQNGvcrdF7K7G4` was verified and promoted; the final matching
Git-main build is READY on the public hostname as
`dpl_99m6RCy9SMZe85cbNnWJka8ALjAn`
(`daily-digest-q31yqone6-ckm13.vercel.app`). 207 unit tests, production build/type
checking, About lint and the isolated desktop/mobile information-page checks
passed. The live About page was inspected in the browser; the final deployment's
10-minute error-log query returned zero records. Existing account restrictions
and payment availability are unchanged. Google sign-in was discussed as a
recommendation only; no OAuth configuration or login-flow change was made.

The authorized revision `cf41463b28f238e481c98af4653b02bce6be9a25` is now on
GitHub `main` and `codex/reader-accounts`. It includes the latest released
`d69dbb8` publication-watchdog and recovery fixes plus the refined About copy.
The public hostname `https://daily-digest-wine-two.vercel.app` was verified on
READY Production deployment `dpl_8AiWmAm3p7dTJYuH5a8SyrimxpwS`
(`daily-digest-fil4p5vff-ckm13.vercel.app`). The initial tested Production build
`dpl_AmySLCLnA45gUM6BXDYnNBHygMGC` was promoted before the matching Git-main
build completed and took over the aliases. The previous live deployment was
`dpl_238DgihBL5HfFyc4XZsdJHghegFq`, from `d69dbb8`.

Production has `READER_ACCOUNTS_ENABLED=true`, a server-only
`READER_AUTH_TEST_EMAIL` set to the address supplied by the owner, and the
canonical public `APP_URL`. The address is not included in repository docs.
Public registration and paid checkout remain unavailable. Existing model,
editorial and database configuration was retained; no migration, real email
send, reader-data write, article generation or publication was performed by
the release verification.

Validation: 206 unit tests, production build/type checking, changed-file lint,
the full isolated account/browser/API flow and restricted-email browser flow
passed. Anonymous public requests returned 200 for the home, About, account,
login, privacy and terms pages; sync returned 401 and review redirected with
307. The real browser loaded the restricted login form directly on the public
hostname without Vercel authentication and recorded no browser console errors.
The three 2026-12-07 article-edition payloads and junior color PDF had unchanged
SHA-256 hashes. A 15-minute error-log query on the final deployment returned
zero records. These are release checks, not real email/two-device acceptance.
Reports are under `.runtime/production-reader-*` and `output/accounts-qa/`.

## Current manual acceptance

On 2026-12-07 the owner reported signing in with their private email earlier
that day and requested a real two-device acceptance plan. The exact hostname
used for that sign-in has not been confirmed. The latest Preview account page
was opened successfully in Chrome and the in-app browser, both as a guest;
no email was sent and no account records were changed by this check.
Use [the manual acceptance plan](READER_ACCOUNT_ACCEPTANCE.md) to verify both
devices on the same Production hostname after the authorized release is READY.
Public registration and payments remain deferred.
Owner-reported sign-in is not yet evidence of two-device or review-progress sync.

## Preview rollout

The following is historical Preview rollout context; use the Production URL
above for the current owner acceptance test.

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
  was refined at the owner's request to describe virtual editors driven by a
  dedicated AI model, while retaining the review limits, conceptual-illustration
  disclosure and original-source links. This copy revision is included in the
  Production release above; the older Preview retains its earlier text.
- About is centered on the product purpose: daily English reading for students,
  connection to current events, three levels for the same topics, and vocabulary,
  comprehension, listening, print and reading-history tools that support practice.
  AI is mentioned in the final source/creation disclosure, not used as the lead
  selling point. The About page no longer leads into unfinished account/payment
  plans; current account availability remains explained on the account/legal pages.
- Top reader navigation: issue calendar, reading records/account, about.
  There are no editor/review/admin links in that navigation or the empty-issue CTA.
- Editorial access in the owner-only revision: sign in as the configured owner,
  open `/account` → **網站管理** → **進入編輯室**, then unlock with the existing
  management password. Public footers contain no management entry. Direct page
  and API requests also require the verified owner; ordinary reader/paid accounts
  cannot unlock management even with the password. Editor cookies are owner-bound.
- `/review`, packet review and benchmark review enforce the owner and editorial cookie
  before rendering, including when READER_ACCOUNTS_ENABLED is false. Only explicit
  offline demo mode retains fixture review access. This is actual authorization,
  not protection by hiding a link.
- Footer is transparent with a thin rule, a publisher logo, reader storage status
  where relevant and information links, without a management entry. No solid banner.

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
