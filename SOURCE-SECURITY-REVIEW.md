# Public job-source review — 16 December 2026

This review covers ordinary public documentation, small read-only requests, the collector code and dependency lockfile. It is not a penetration test, malware certification, or proof that a provider has no vulnerabilities. No third-party scripts, attachments, images, login sessions or application endpoints were used. Public job data remains untrusted.

## Rooster: enabled with a source-displayed listing date

The owner confirmed written permission covering the search endpoint and displaying public job metadata. Rooster's [terms](https://rooster.org/terms-of-service/) restrict unsupported scraping and require separate written authorization for vulnerability testing. No such testing was attempted.

The exact POST search returned HTTP 201, application/json and 944 reported postings using verified TLS and a connection pinned to a public IPv4 address. Five rows were inspected. `created_at` values were timezone-free SQL timestamps. The matching public posting had inert Next.js job data and a JobPosting JSON-LD object, but neither supplied publication dates. Some older jobs had recent `updated_at` values, so results cannot be treated as publication ordered.

The initial owner-confirmed created_at interpretation was contradicted by concrete search-card examples subsequently supplied by the owner. The four cards show Posted on December 16/15, matching updated_at exactly at the calendar-date level; created_at is December 7/8. Rooster now uses updated_at with meaning source-display-date and basis matched-source-display. This does not establish original publication or distinguish a repost from an edit. UTC+05:30 remains owner-confirmed. The source UI could not be independently rendered in this environment; the correspondence is based on the supplied card text and live public API records. Cards are labeled Listed, and the seven-day filter follows the source's displayed listing dates. Missing/invalid/future listing dates remain excluded, without creation/discovery fallback.

`node collector/verify-rooster.mjs` samples five rows and prints counts, safe diagnostic codes, the configured field/basis/offset and whether timestamps carry offsets. It never writes or imports jobs. The earlier 943-job, 19-page preflight found zero under the now-superseded created_at policy; that was not evidence that the website had no recent listings. Regression fixtures cover all four reported titles and their matching displayed dates. The corrected live read-only scan completed successfully in 19 requests at 2026-12-16T11:20:22.637Z and returned five eligible jobs. The owner-approved budget remains 50 rows per page, at most 25 pages, a ten-second gap, and incomplete status on exhaustion. Complete empty results are successful; inconsistent pagination remains incomplete.

The new client enforces the exact search endpoint and body, fixed non-secret headers, HTTPS/443 with certificate verification, public-address DNS validation and connection pinning, no redirects or retries, a total 15-second request deadline, 5 MiB response cap, and bounded JSON depth/fields. It requests identity encoding and rejects compressed responses rather than exposing a decompression path. A module-wide queue serializes requests. Scheduled refreshes persist throttling cooldowns as optional `nextAllowedAt` in existing stream status; future runs skip network access until the later of a valid Retry-After or 24 hours. Read-only checks honor supplied/cached status but only print newly encountered cooldowns, never write state or schedule retries. Operators must honor those printed times before another explicit manual check.

Only whitelisted summary metadata is mapped. Descriptions, logo/application destinations, contacts and arbitrary payload fields are discarded. Source flags such as `is_verified` are not security evidence. Original posting URLs are constructed from validated numeric IDs. React renders metadata as escaped text.

## Remaining sources: review findings, no new activations

Existing adapters and previously configured provider states are retained. These observations do **not** declare them approved under the stricter new transport requirements. No additional board, runtime host or conditional source was enabled by this change.

| Source | Evidence reviewed | Remaining activation/review requirement |
| --- | --- | --- |
| ITPro | Official [RSS directory](https://itpro.lk/rss/) expressly describes bots/dashboards; [developer page](https://itpro.lk/developer/) documents listing/detail APIs. Existing app uses its separately documented public MCP interface. | Retain the existing interface; do not switch to challenged RSS/HTML paths. Review that transport's DNS pinning and provider-session isolation separately. |
| Greenhouse / INFUSE | Official [Job Board API](https://docs.greenhouse.io/job-board.html) documents public GET requests and a first-publication field on details. | Verify employer ownership and live field availability; do not require a detail-only date field on list rows or substitute updated_at. |
| Lever / four supplied boards | Official [Postings API](https://github.com/lever/postings-api) documents public posting retrieval. | Confirm each employer's board ownership and applicable aggregation rules. Tighten per-board query/method policy and DNS pinning. |
| SmartRecruiters / four supplied boards | Official [Posting API](https://developers.smartrecruiters.com/docs/posting-api) describes public postings and credentialed internal access. | Public unauthenticated GET only; never send keys/tokens. Confirm ownership and detail-ID path validation. |
| Workday / LSEG, PwC, Unilever | Existing code and prior verification report HTTP 429/security responses. | Remain disabled. Verify employer permission and access; never bypass challenges. Validate externalPath before URL normalization. No new tenants authorized. |
| XpressJobs | robots.txt returned 200, empty Disallow and a sitemap URL; existing runner checks report challenges and unverified dates. | Remain disabled. Robots allowance is not independent permission or security approval; resolve access and date evidence. |
| TopJobs | Existing adapter inspected; robots.txt returned 302, not followed. | Resolve the policy destination through human review, confirm applicable collection rules and migrate transport protections before expanded access. Existing SDQ scope is not broadened to all vacancies. |
| JobEka | robots.txt returned 200, allows `/`, disallows `/admin/` and excludes Amazonbot. Existing collector uses static parsing. | Confirm applicable terms/permission and strict transport limits. Current exhaustive history traversal can exceed the supplied reference's conservative budget; never silently truncate into success. |
| DreamJobs | robots.txt returned 200 with empty Disallow. Existing collector uses static JobPosting parsing. | Verify terms/permission and exact canonical host before activation changes. DNS pinning and per-adapter transport policy remain to be migrated. |

Rooster's robots.txt returned 301; no redirect was followed or runtime host added. Other providers already in the project but outside the supplied reference were not added or expanded.

## Local code and dependency findings

The legacy expanded transport accepted nonstandard ports, fragments and arbitrary caller headers. Offline tests demonstrated forwarding synthetic Cookie/Authorization values; no real credentials were used and this does not establish a historical leak. This change rejects those inputs and prevents Rooster from using that legacy transport. Canonical posting validation now rejects nonstandard ports too.

The older transports still need a separately tested migration to DNS pinning, adapter-specific method/query schemas, stricter parser/response limits and conservative rate-limit handling. Their existing exact-host restrictions reduce exposure but are not equivalent to those controls. Do not use their existing active flags as new security approval.

`npm audit --package-lock-only --ignore-scripts --json` reported zero known vulnerabilities in the full lockfile during this review. No dependencies were added. This is an advisory check, not a guarantee against unknown vulnerabilities. Daily collection remains on the existing isolated GitHub runner, with browser profiles absent and publishing credentials supplied only to the publish step. No deployment or production data publication is part of this local change.

## Follow-up source implementation ? 16 December 2026

The owner confirmed automated JobNest collection/display permission despite its published scraping restriction, and confirmed XpressJobs rights and UTC+05:30. XpressJobs pages are JavaScript shells; first-party code was inspected as inert text only during discovery. No scripts are fetched or executed by scheduled collection. Its public request includes postedIn, IT sector 30, and the detail top-level createdDate is used by its own JobPosting code. Seven-day/24-hour searches returned 59/22 listings locally; the new adapter returned four eligible roles. Null list dates and the site's fallback to today are never used.

Sysco's supplied Workdaysite host returned 44 Sri Lanka jobs. A Software Engineer detail (R270991) established the board, absolute startDate and public posting route. LSEG's supplied page still returned HTTP 429 with cf-mitigated challenge; no further LSEG requests or challenge bypass were attempted. JLL/PwC/Unilever are removed from network configuration, with historical public-link recognition only.

JobNest's public listing POST and vacancy.php detail GET returned ordinary HTML without authentication. Only category filters, numeric paging, explicit Posted dates and matching details are parsed; all account/applicant/notification/sharing functions and embedded resources are ignored. The exact IT category slugs and all-valued defaults were observed in the public page.

Native transport protections are shared with Rooster and new paths have separate strict policies. The four retired unavailable families have no HTTP targets or probes. Legacy status decoding does not restore collection permissions. Candidate activation requires complete read-only verification from the GitHub runner; local reachability alone is not production evidence.
## Production runner verification — 16 December 2026

Read-only GitHub Actions run 49829617566 completed JobNest collection (seven eligible jobs, 26 requests) and Sysco LABS collection (two eligible jobs, nine requests). These adapters may be activated. XpressJobs returned a security challenge on its first request; keep it disabled and hidden, without retrying or bypassing the challenge. LSEG remains disabled following its earlier HTTP 429 challenge. These observations verify bounded public extraction behavior; they are not a guarantee that a third-party website has no vulnerabilities.

