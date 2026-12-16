# Lanka Engineering Jobs

A personal Sri Lankan software engineering job board built with React, Vite, and Node.js. Providers include Eight5, ITPro, TopJobs and the expanded job sources below, including Rooster with an owner-confirmed UTC+05:30 publication-date policy. Google Search is excluded because its robots rules disallow automatic search-page crawling. No account, alert system, database, or paid service is needed.

## Current source status

Eight5's owner permission for scraping and displaying minimal listing metadata was confirmed by the repository owner on 7 December 2026. Live ingestion uses public category HTML and cumulative page URLs, followed by eligible detail pages for source dates and application links. It does not call /api/, run page scripts, or visit downstream sites. Only minimal metadata is published; descriptions, logos, contact details, and synthetic test records are excluded.

Eight5 collection is sequential with two-second spacing, 15-second request timeouts, at most two retries, 200 total requests, and an eight-minute deadline. Counts and final listing metadata must match before disappeared jobs are removed. Source errors or incomplete refreshes preserve each affected source's eligible records. Seven-day expiration still removes expired records and ledger entries on every run, including total source failure.

## Local setup

Use Node.js 22.12 or newer (CI uses Node 22).

```sh
npm ci
npm run dev
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The dev server resolves `/data/revision` to the latest public `job-data` commit, then loads `/data/<commit>/jobs.json` and `status.json` from that immutable snapshot. Until that branch is published, the board reports a feed loading error alongside its source-unavailable state. `npm run collect` writes the collected live feed into ignored `.cache/job-data`; it never imports fixtures. This command now performs real source requests. A deliberate production-unavailable state is distinct from a successful refresh with zero eligible jobs.

## Filters and dates

Eligible opportunities include Software Engineer, Software Developer, Web Developer, Full Stack, Frontend, Backend, Mobile, and Application Developer roles, plus the related infrastructure, AI/data and security roles described below. Supported levels are: associate, junior, graduate, regular, their combinations, and technology specializations. Senior-only jobs are excluded. Mixed titles that also offer a non-senior level remain unchanged, with only non-senior badges and filters displayed. Internships (including structured employment type and mixed associate/intern listings), trainees, technical leads, staff, principal, architects, and engineering managers are excluded. Descriptions do not affect eligibility. Multi-level listings match any selected role. Search matches title, company, and location; all levels are visible by default.

Only jobs posted on **today and the previous six Sri Lankan calendar dates** are published and displayed. On December 8, that means December 2?8 inclusive; it is not a rolling 168-hour window. The default date filter is **Last 7 days**, with separate choices for Today, Yesterday, and 2?6 days ago. Filters combine with category, role level, and search. Date-only sources display a date without an invented posting time. Missing, unverified, or future posting dates are excluded. Remote jobs require explicit Sri Lanka eligibility; unclear overseas jobs are excluded.

Expired jobs are hidden at Sri Lankan midnight even before another collector run. Every run prunes expired jobs and the bounded first-seen ledger, including when all sources fail. Only successful, complete source snapshots remove disappeared listings; partial or failed sources preserve remaining eligible records. Known first-seen dates survive repeat runs and proven cross-source deduplication while retained. Migration discards old ledger-only IDs whose posting date cannot be established. `Newly found` lasts 48 hours and never substitutes for a source posting date. Source data is marked stale after 36 hours without a successful refresh.

Retention applies to the **current JSON feed and ledger**. Earlier Git commits still contain historical snapshots; no history rewriting or permanent deletion from GitHub backups is performed.

## Data and manual refreshes

The separate `job-data` branch contains `jobs.json`, `status.json`, `seen.json`, and a `vercel.json` disabling all deployments for that branch. It contains no workflow or application code. The browser anonymously resolves the latest commit through a same-origin Vercel rewrite, then reads jobs and status from the same immutable snapshot. This avoids GitHub raw branch caching observed during verification. Responses use no-store headers and unique query parameters; feeds are loaded at runtime, never bundled during builds. Publishing changes requires neither a code change nor a production redeployment. Each page load or manual refresh uses one anonymous GitHub API request (normally limited to 60 requests/hour per IP). Rate-limit errors retain already loaded results and show a feed warning; no token is sent to the browser.

After release, open **Actions → Refresh job data → Run workflow**, select **main**, and inspect the summary and `job-data` commit. The summary lists each source/category's outcome and last successful refresh time in UTC, so a partial run identifies the affected category. A complete collection reports `success` and publishes eligible real jobs. An incomplete collection preserves existing jobs and reports `partial`. Unexpected errors or incomplete collections fail the workflow after publishing safe status. No response bodies or credentials enter the feed.

The workflow runs daily at `30 6 * * *` UTC, approximately **12:00 noon Sri Lanka time**, while your computer is off. GitHub may delay or drop scheduled runs; public-repository schedules can be disabled after 60 days without repository activity. Re-enable under Actions and run manually if disabled. A configured schedule is not evidence that a scheduled run occurred. See [GitHub schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Releases and hosting

The initially empty repository requires one authorized empty seed on `main`. Create `dev` from it, develop on `feature/eight5-job-board`, and open a checked feature PR into `dev`. Release through a checked `dev` → `main` PR, respecting any required reviews. Future fixes use `fix/*` from `dev`. Keep development commit identity unchanged; only automated data commits use `github-actions[bot]`. The publisher checks its branch, file allowlist, validated payload, and hard-coded destination; it never pushes `main` or `dev`.

Connect the personal repository to **Vercel Hobby**, set production branch **main**, framework **Vite**, build **npm run build**, and output directory **dist**. Use only the included `.vercel.app` address. Check a feature preview before merging the release PR. Production deploys automatically after the release merges. Both application configuration and the data branch's own configuration disable `job-data` deployments. Do not enable analytics add-ons, databases, trials, or paid plans.

This public repository uses standard Ubuntu GitHub runners, with no stored artifacts or Actions dependency cache. [Standard public-repository runner usage is free](https://docs.github.com/en/billing/concepts/product-billing/github-actions). [Vercel Hobby](https://vercel.com/docs/plans/hobby) includes ongoing free allowances, including 100 GB monthly transfer and one million CDN requests. A static personal board with one daily data update fits comfortably; account plan and remaining shared allowance must still be verified when connecting. Exceeding Hobby limits can pause service. No automatic paid upgrade is part of this project. Keep repository visibility unchanged; if it becomes private, stop and resolve authorized public-data delivery before proceeding.

## Release verification

1. Run clean install, lint, unit tests, build, and desktop/mobile browser tests.
2. Verify the preview, source-unavailable state, and anonymous runtime JSON responses.
3. Merge both PRs after passing checks, then manually run production refresh twice.
4. Confirm the live attempt timestamp changes with unchanged `main` SHA and production deployment ID. Check no data-branch Vercel build occurred.
5. Verify real jobs, one original link, complete pagination, and a live job-data update without redeployment. Never insert fixtures into production to simulate this proof.

Actual deployment URLs, PRs, observed workflow outcomes, and remaining access requirements belong in the implementation handoff; never report an unobserved deployment or scheduled run as successful.

Each job card always offers **View post** to its original provider's detail page. A separate **Apply** action appears only when that provider supplies a safe HTTP(S) application link; that destination may be an announcement with its own application button. The collector visits only approved provider pages. It never follows LinkedIn, employer sites, or other downstream application links. Email-only forms are available through View post; email addresses are not copied into the feed.

## Learn the issue-to-release workflow

For this seven-day/multi-source change, the requested workflow is **PR-only: do not create new issues**. The following issue examples are historical guidance.

An **issue** explains the problem or desired outcome. A **pull request (PR)** contains the changes that implement it.

| Label | Use it when | Example |
| --- | --- | --- |
| enhancement | Adding or changing a requirement | Show only today's and yesterday's jobs |
| bug | Existing behavior violates an agreed requirement | A senior-only job appears after the exclusion is released |
| documentation | Improving instructions | Explain the release workflow |

To create an issue manually, open this repository's **Issues → New issue**, enter a clear title, choose its label, and describe current behavior, requested behavior, acceptance criteria, and how to test it. Use acceptance checkboxes such as `- [ ] Jobs older than yesterday are hidden`. Explain why you chose the label. Submit the issue before starting implementation.

1. Start an issue-numbered branch from **dev**, such as `feature/7-recent-jobs`, `fix/<issue>-<name>` for a defect, or `docs/10-workflow` for instructions.
2. Implement one issue at a time, run the relevant checks, and commit tested changes with a short subject and the existing Git identity.
3. Push the branch temporarily. On GitHub, open a PR with **base: dev** and **compare: your branch**. Include `Refs #7`, the resulting behavior, and test results.
4. Review the diff and passing checks, merge into dev, then delete only that temporary remote branch. A merge into dev is integration, not production release.
5. Open a release PR with **base: main** and **compare: dev**, referencing the included issues and implementation PRs. Keep dev when merging this PR.
6. Verify the Vercel production deployment and data refresh. Comment on each issue with its PR links and verification evidence, then close it as **Completed**. Reopen an issue if its acceptance criteria subsequently fail.

`Refs #7` provides a cross-reference without closing the issue. GitHub closing keywords such as `Closes #7` apply when the PR targets the default branch, main; they do not close an issue when a PR merges into dev. This project deliberately closes issues after live verification instead. See [GitHub's linking documentation](https://docs.github.com/en/issues/tracking-your-work-with-issues/using-issues/linking-a-pull-request-to-an-issue).

Permanent origin branches are **main**, **dev**, and **job-data**. Keep at most one temporary feature or fix branch there while its PR is active, and remove it after merge. Local work branches may remain. Never commit credentials; local environment files, Vercel metadata, and verification caches are ignored.

This batch demonstrates the process: [date issue #7](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/7) → [PR #11](https://github.com/Ashfaq-Riyaldeen/job-finder/pull/11); [role issue #8](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/8) → [PR #12](https://github.com/Ashfaq-Riyaldeen/job-finder/pull/12); [link issue #9](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/9) → [PR #13](https://github.com/Ashfaq-Riyaldeen/job-finder/pull/13). [Documentation issue #10](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/10) tracks this guide; its timeline links the documentation PR and final release evidence.

A real defect found during final review is tracked as [bug #15](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/15): abbreviated senior specialization titles could bypass the senior-only exclusion. This contrasts with the enhancement issues, which change earlier requirements.

## Grouped technology categories

The four tabs combine software_engineering/fullstack, devops/cloud, ml_ai/data_science, and security. Related developer, infrastructure, data/BI and cybersecurity roles are included; senior-only, leadership, internship, teaching, sales and recruitment positions are excluded. Mixed senior/non-senior opportunities remain eligible. Plain titles marked Senior by structured metadata are excluded. Role filters use Associate, Junior, Graduate, and Regular across all groups.

Schema version 2 adds group and source-category memberships, per-source refresh status, and feed updatedAt. lastSuccessfulRefreshAt means the last run where all seven categories completed. Complete categories replace their previous memberships; failed categories retain eligible last-good records. A post found in several categories has one canonical ID and one All-categories card. Detail pages are fetched once per run. If every source fails, jobs and discovery history remain unchanged. The browser still hides expired records. Version-1 software feeds remain readable during migration. No additional cache file or credentials are published.

Daily collection now runs around noon Asia/Colombo (06:30 UTC). GitHub can delay schedules. This update uses PRs only at the owner's request; existing issues and the optional issue-learning guide remain intact. No SMS or alert feature is included.


## Additional source adapters and schema migration

The repository owner confirmed scraping permission for the supplied job boards. ITPro advertises official [RSS feeds](https://itpro.lk/rss/) and an [API](https://itpro.lk/developer/). The ITPro collector uses its documented public, read-only [MCP interface](https://itpro.lk/ai-powered-job-search/) at `https://mcp.itpro.lk/mcp`. A plain Node HTTP client performs initialization and calls only `search_jobs` and `get_job_details`; collection needs no account, API key, AI model, or paid service. Protected HTML and RSS endpoints are no longer required for daily collection.

TopJobs uses public HTML from the supplied SDQ/OPEN category. Opening dates are date-only and cards label them **Opened**, rather than claiming an exact posting timestamp. The Listing date filter uses each source's posting or opening date. A known Sri Lankan location is required; ambiguous locations are skipped. Browse-table vacancy counts such as `(1)` are ignored only for detail-title verification; original card titles are preserved. The current public single-page listing is fully enumerated and eligible records must remain consistent at the end of collection. If pagination changes to multiple pages without a verified public traversal, the adapter reports incomplete and preserves prior data rather than claiming a complete refresh.

ITPro has a 20-minute deadline, at most 120 requests including protocol initialization/retries, ten-second spacing, 15-second request timeouts, and two retries for temporary network/server errors or throttling, respecting Retry-After. Responses are bounded to 2 MiB, and protocol sessions stay in memory. TopJobs retains its 100-request/15-minute budget and two-second spacing. Hosts run independently in parallel; requests within each host remain sequential. The existing Eight5 budget stays at 200 attempts/eight minutes. The Actions job has a 30-minute ceiling, uses a standard Ubuntu runner, and remains scheduled at **06:30 UTC / 12 noon Asia/Colombo** with workflow_dispatch. Scheduled runs can be delayed by GitHub.

`jobs.json`, `status.json`, and `seen.json` now use schema version 3. Jobs preserve provider provenance and provider-specific identities; records merge only when approved canonical job links prove they refer to the same vacancy. Original provider metadata takes priority, not title/company similarity. The ledger stores only IDs, first-seen times, and source posting dates within the current seven-day window. Per-stream status records preserve last-success times; Rooster participates in active-source outcomes when expanded collection is enabled. The browser still accepts legacy v1/v2 feeds during migration.

Rooster is enabled through the existing expanded-source switch. It uses `updated_at` as the site's displayed listing date: the owner supplied four search cards whose Posted on dates match that field, while their `created_at` dates are December 7-8. UTC+05:30 is owner-confirmed. This is a source-displayed listing date, not a claim of original publication; Rooster cards say Listed. Timezone-free timestamps receive `+05:30`; explicit offsets are preserved. Missing dates are not replaced with creation or discovery time. Rooster's `class` field is an industry category, not seniority. Run `node collector/verify-rooster.mjs` for a five-row diagnostic or `node collector/verify-sources.mjs --only rooster/technology` for a complete read-only scan; neither publishes jobs. The budget remains 25 pages of 50 rows with ten-second spacing. The earlier zero-result scan used the wrong field for the site's display. The corrected read-only scan completed 19 pages and returned five eligible jobs on 16 December 2026. See [the source security review](SOURCE-SECURITY-REVIEW.md).

Rooster rate-limit failures persist an optional `nextAllowedAt` UTC timestamp in schema-v3 stream status. Later scheduled runs skip requests until the later of Retry-After or 24 hours; successful collection clears the expired cooldown. Read-only commands load `.cache/job-data/status.json` when present, or accept `--status <path>` for another existing data directory. They never write cooldown state: if a manual check encounters throttling, honor its printed nextAllowedAt before another manual attempt. The source verification workflow reads the job-data status and offers a Rooster-only scope. Release the compatible website reader before publishing the new Rooster stream; existing feeds remain readable.

Before the first v3 publication, temporarily disable the refresh workflow, release and verify the compatible Vercel reader, then re-enable the workflow and run a manual refresh. All publishing continues to be restricted to job-data. On total collection failure, the publisher independently recomputes permitted retention and rejects unrelated job edits or additions. No fixtures, response bodies, descriptions, personal contact data, credentials, or application submissions are published.


## ITPro public MCP collection

The former RSS/detail collector received Cloudflare HTTP 403 challenges from the GitHub runner on December 8, 2026. The replacement uses ITPro's officially published read-only MCP interface, rather than the challenged HTML path. No challenge bypass is attempted. RSS/JSON-LD parsers remain available only for source-contract tests and comparison.

Discovery searches the existing eligible role nouns: engineer, developer, analyst, scientist, consultant, specialist, administrator, and SRE. Search is relevance/spotlight ordered, so the collector exhausts `has_more` pagination rather than stopping at an older date. The interface currently returns pages of 50 even when 20 is requested; actual response pagination is validated. Duplicate IDs across queries are fetched once; repeated/overlapping pages trigger one fresh traversal of that query, then fail safely if still inconsistent. Missing required metadata or an incomplete traversal preserves prior eligible ITPro results.

Only the five supplied categories are configured. Official category IDs are Software Engineering 21, Web Development 42, IT and Operations 37, DevOps and Cloud 44, and AI and Data 18. Work types are Full-time 1, Part-time 2, Freelance 3, Internship 4, and Contract 8. Internship type 4, senior-only/leadership titles, and the existing excluded roles are rejected. Job descriptions never affect eligibility. Structured locations must identify Sri Lanka or its towns; exact Remote values use ITPro's published Sri Lankan applicant scope. Explicit foreign/restricted or unclear locations are excluded.

MCP `created_on` values are interpreted in Asia/Colombo (UTC+05:30), verified against the same records' explicitly offset RSS publication dates. Discovery time is never substituted. Only the current seven Sri Lankan calendar dates are retained. The search result's original job URL is checked against the detail ID; the detail response's company website is never treated as an application link. Without an explicit application destination, cards show View post.

Run a read-only source check with `node collector/verify-itpro.mjs --connectivity`, or verify all five categories with `node collector/verify-itpro.mjs`. These commands print only safe progress/counts and never write data files or publish Git commits. Full collection can take several minutes because request spacing and complete pagination are intentional. The normal production command remains `npm run collect`, and GitHub Actions publishes only job-data.

A successful complete refresh advances all five ITPro last-success timestamps, including categories with zero eligible jobs, and clears the former challenge warning. If the official public interface becomes unavailable, its errors remain separate from healthy providers and seven-day expiration still runs. No full descriptions, logos, contacts, session identifiers, credentials, or fixtures are published.

## Expanded job sources

The source inventory supplied by the owner is adapted to this board's existing four technology groups and associate/junior/graduate/regular levels. It is not a CV-matching or AI-scoring integration. There are 18 registered families including Eight5, with 14 explicitly configured employer boards. No AI model, OCR, paid API, database, browser profile, or downstream-site scraping is used.

| Family | Method / configured employers | Availability |
| --- | --- | --- |
| Eight5, ITPro, TopJobs | Existing public collectors; ITPro uses plain read-only MCP HTTP | Retained |
| ikmanJOBS | Public keyword searches; embedded JSON; `adDate`, never bump time | Enabled after runner verification |
| HotJobs | Sitemap, identical duplicate JSON-LD and matching Next.js job record | Enabled after runner verification; structured country overrides misleading JSON-LD defaults |
| JobEka | Keyword pagination, open cards and detail JSON-LD | Enabled after runner verification |
| DreamJobs | Browse and industry pages; JobPosting metadata | Empty sections require explicit no-jobs evidence |
| GovernmentJobs | All-vacancy cards with published date and institution | Relevant technology titles only; no ad transcription |
| Greenhouse | INFUSE | Public board API; first publication, never update date |
| Lever | FreeBalance, RWS TrainAI, Welo Global, Dijital Team | Public paginated postings, source creation timestamp |
| SmartRecruiters | Q4US, IFS1, Navitas, BoschGroup | Sri Lanka filter plus country validation and released date |
| Workday | LSEG, Sysco LABS, JLL, PwC, Unilever | Pending verification responses from the five public APIs |
| XpressJobs | Public APIs responded locally; challenged on the GitHub runner | Pending source access and verified publication date/timezone; search dates can be null |
| Rooster | Public POST search, bounded full traversal | Source-displayed listing date from updated_at / UTC+05:30; created_at is not used for recency |
| Ashby | No employer identifier supplied | Pending configuration |
| Careers360 | HotJobs coming-soon page | No independent feed verified |
| Jobber | Local timeout and HTTP 522 on the GitHub runner | Unavailable |
| JobsNet | TLS certificate validation failed | Unavailable; TLS verification is not disabled |

`shared/boards.mjs` contains the 14 public employer identifiers. `shared/sources.mjs` defines providers, streams and canonical identities. Employer IDs form part of ATS identities, and original provider memberships are retained. A source filter matches any provenance record on a deduplicated card. No fuzzy title/company merging is used.

On 11 December 2026, a [read-only standard-runner verification](https://github.com/Ashfaq-Riyaldeen/job-finder/actions/runs/48774588989) completed all 14 expanded active streams, returning four eligible jobs: two JobEka and two Dijital Team postings. Other active streams completed with zero eligible jobs. JobEka exhausted 438 requests in about 17 minutes, including its 238-page engineer search history; source checks are intentionally bounded rather than truncated into a false complete snapshot. The runner also confirmed the pending-source limitations in the table above. An empty result is not a claim that the board has no jobs outside these title, seniority, country and publication-date filters.

Listing dates qualify for the current seven Sri Lankan calendar dates using each source's established policy. Rooster uses the updated_at date corresponding to its displayed Posted on label, with owner-confirmed UTC+05:30; other sources retain their existing publication/opening policies. No discovery-time or expiry-date fallback is used. Image ads require sufficient title, employment, location and listing metadata outside the image. Missing required evidence is reported instead of invented. Relevant details are refreshed each day.

There are four source workers. Expanded hosts use a shared sequential queue (1.5 seconds for HTML, 0.5 seconds for APIs), 20-second request timeouts, bounded 8 MiB responses, at most two retries with Retry-After, a 650-request/25-minute per-stream limit and a shared 55-minute collection deadline. Existing stricter budgets remain. The Actions job ceiling is 60 minutes. Pagination caps are incomplete results, never permission to remove unseen jobs. The site's current JSON/ledger retention and last-good-data rules remain unchanged.

Read-only checks: `node collector/verify-sources.mjs` checks expanded active collectors; `--only lever/rws,hotjobs/technology` selects streams; `--pending` checks blocked/unconfigured families without publishing. The **Verify public job sources** workflow provides these checks on a standard GitHub runner with contents-read permission only. Tests use synthetic fixtures exclusively; they are never public results.

Rollout: release the compatible website first, verify it reads the previous feed, then set the non-secret GitHub Actions repository variable `EXPANDED_SOURCES_ENABLED=true`. Before activation the new streams show pending and existing sources continue daily. The default remains false if the variable is absent. Only verified active providers participate in success/failure totals; pending families show their exact limitation separately. Daily refresh remains 06:30 UTC / noon Sri Lanka time on the public repository's free standard runner. Vercel Hobby hosts the static app; no Vercel function is used for the long scan, and job-data builds stay disabled.
