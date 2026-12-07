# Lanka Engineering Jobs

A personal Sri Lankan software engineering job board built with React, Vite, and Node.js. Eight5 is the only configured source. No account, alert system, database, or paid service is needed.

## Current source status

**Live Eight5 ingestion is pending permission verification. Production contains no sample listings.** On 7 December 2026, the public [robots.txt](https://eight5.lk/robots.txt) allowed public pages but disallowed `/api/`. The [terms](https://eight5.lk/terms) retained content rights; no official public feed or grant covering automated collection and metadata republication was verified. Robots permission alone does not establish reuse permission. No special restriction on linking was found in those terms, but permission covering metadata reuse and original listing links remains unverified.

The production adapter makes no source requests and reports `source-unavailable`. Enabling it requires public documentation or written permission covering collection, minimal metadata display, pagination, and outbound links. Implement that verified method through a `fix/*` branch from `dev`; do not bypass the gate with an environment variable. Never scrape downstream sites, including LinkedIn. Synthetic data exists only in tests.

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

The dev server resolves `/data/revision` to the latest public `job-data` commit, then loads `/data/<commit>/jobs.json` and `status.json` from that immutable snapshot. Until that branch is published, the board reports a feed loading error alongside its source-unavailable state. `npm run collect` writes an unavailable-state feed into ignored `.cache/job-data`; it never imports fixtures. A deliberate production-unavailable state is distinct from a successful refresh with zero eligible jobs.

## Filters and dates

Allowed titles retain the Software Engineer role: associate, junior, graduate, regular, senior, combinations of allowed levels, and technology specializations. Internships (including structured employment type and mixed associate/intern listings), trainees, technical leads, staff, principal, architects, and engineering managers are excluded. Descriptions do not affect eligibility. Multi-level listings match any selected role. Search matches title, company, and location; all levels are visible by default.

Listings sort by first-seen time. `Newly found` lasts 48 hours. `Posted` appears only for an explicit source posting date; discovery time is never substituted. All displayed times use Asia/Colombo. Data becomes stale 36 hours after the last successful complete refresh. A failed or partial refresh preserves the last good listings. Complete refreshes remove disappeared jobs, but a minimal ID/timestamp ledger preserves original first-seen dates if jobs return.

## Data and manual refreshes

The separate `job-data` branch contains `jobs.json`, `status.json`, `seen.json`, and a `vercel.json` disabling all deployments for that branch. It contains no workflow or application code. The browser anonymously resolves the latest commit through a same-origin Vercel rewrite, then reads jobs and status from the same immutable snapshot. This avoids GitHub raw branch caching observed during verification. Responses use no-store headers and unique query parameters; feeds are loaded at runtime, never bundled during builds. Publishing changes requires neither a code change nor a production redeployment. Each page load or manual refresh uses one anonymous GitHub API request (normally limited to 60 requests/hour per IP). Rate-limit errors retain already loaded results and show a feed warning; no token is sent to the browser.

After release, open **Actions → Refresh job data → Run workflow**, select **main**, and inspect the summary and `job-data` commit. The expected current outcome is `source-unavailable`, not a successful collection. Attempt time updates remain real production status updates. Unexpected errors or incomplete collections fail the workflow after publishing safe status. No response bodies or credentials enter the feed.

The workflow runs daily at `47 1 * * *` UTC, approximately **7:17 a.m. Sri Lanka time**, while your computer is off. GitHub may delay or drop scheduled runs; public-repository schedules can be disabled after 60 days without repository activity. Re-enable under Actions and run manually if disabled. A configured schedule is not evidence that a scheduled run occurred. See [GitHub schedule behavior](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule).

## Releases and hosting

The initially empty repository requires one authorized empty seed on `main`. Create `dev` from it, develop on `feature/eight5-job-board`, and open a checked feature PR into `dev`. Release through a checked `dev` → `main` PR, respecting any required reviews. Future fixes use `fix/*` from `dev`. Keep development commit identity unchanged; only automated data commits use `github-actions[bot]`. The publisher checks its branch, file allowlist, validated payload, and hard-coded destination; it never pushes `main` or `dev`.

Connect the personal repository to **Vercel Hobby**, set production branch **main**, framework **Vite**, build **npm run build**, and output directory **dist**. Use only the included `.vercel.app` address. Check a feature preview before merging the release PR. Production deploys automatically after the release merges. Both application configuration and the data branch's own configuration disable `job-data` deployments. Do not enable analytics add-ons, databases, trials, or paid plans.

This public repository uses standard Ubuntu GitHub runners, with no stored artifacts or Actions dependency cache. [Standard public-repository runner usage is free](https://docs.github.com/en/billing/concepts/product-billing/github-actions). [Vercel Hobby](https://vercel.com/docs/plans/hobby) includes ongoing free allowances, including 100 GB monthly transfer and one million CDN requests. A static personal board with one daily data update fits comfortably; account plan and remaining shared allowance must still be verified when connecting. Exceeding Hobby limits can pause service. No automatic paid upgrade is part of this project. Keep repository visibility unchanged; if it becomes private, stop and resolve authorized public-data delivery before proceeding.

## Release verification

1. Run clean install, lint, unit tests, build, and desktop/mobile browser tests.
2. Verify the preview, source-unavailable state, and anonymous runtime JSON responses.
3. Merge both PRs after passing checks, then manually run production refresh twice.
4. Confirm the live attempt timestamp changes with unchanged `main` SHA and production deployment ID. Check no data-branch Vercel build occurred.
5. Once ingestion is permitted, separately verify real jobs, one original link, complete pagination, and a live job-data update without redeployment. Never insert fixtures into production to simulate this proof.

Actual deployment URLs, PRs, observed workflow outcomes, and remaining access requirements belong in the implementation handoff; never report an unobserved deployment or scheduled run as successful.
