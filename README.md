# Lanka Engineering Jobs

A personal Sri Lankan software engineering job board built with React, Vite, and Node.js. Eight5 is the only provider, collected through seven category URLs. No account, alert system, database, or paid service is needed.

## Current source status

Eight5's owner permission for scraping and displaying minimal listing metadata was confirmed by the repository owner on 7 December 2026. Live ingestion uses public category HTML and cumulative page URLs, followed by eligible detail pages for source dates and application links. It does not call /api/, run page scripts, or visit downstream sites. Only minimal metadata is published; descriptions, logos, contact details, and synthetic test records are excluded.

Collection is sequential with two-second spacing, 15-second request timeouts, at most two retries, 200 total requests, and an eight-minute deadline. Counts and final listing metadata must match before disappeared jobs are removed. Source errors or incomplete refreshes preserve the last good feed.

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

Allowed opportunities retain the Software Engineer role: associate, junior, graduate, regular, their combinations, and technology specializations. Senior-only jobs are excluded. Mixed titles that also offer a non-senior level remain unchanged, with only non-senior badges and filters displayed. Internships (including structured employment type and mixed associate/intern listings), trainees, technical leads, staff, principal, architects, and engineering managers are excluded. Descriptions do not affect eligibility. Multi-level listings match any selected role. Search matches title, company, and location; all levels are visible by default.

Only postings from today or yesterday in Asia/Colombo are published and displayed, based on source postedAt rather than discovery time. Future or missing posting dates are excluded. Older records are hidden at midnight even during source failures. Listings sort newest posted first. `Newly found` lasts 48 hours. `Posted` appears only for an explicit source posting date; discovery time is never substituted. All displayed times use Asia/Colombo. Data becomes stale 36 hours after the last successful complete refresh. A failed or partial refresh preserves the last good listings. Complete refreshes remove disappeared jobs, but a minimal ID/timestamp ledger preserves original first-seen dates if jobs return.

## Data and manual refreshes

The separate `job-data` branch contains `jobs.json`, `status.json`, `seen.json`, and a `vercel.json` disabling all deployments for that branch. It contains no workflow or application code. The browser anonymously resolves the latest commit through a same-origin Vercel rewrite, then reads jobs and status from the same immutable snapshot. This avoids GitHub raw branch caching observed during verification. Responses use no-store headers and unique query parameters; feeds are loaded at runtime, never bundled during builds. Publishing changes requires neither a code change nor a production redeployment. Each page load or manual refresh uses one anonymous GitHub API request (normally limited to 60 requests/hour per IP). Rate-limit errors retain already loaded results and show a feed warning; no token is sent to the browser.

After release, open **Actions → Refresh job data → Run workflow**, select **main**, and inspect the summary and `job-data` commit. A complete collection reports `success` and publishes eligible real jobs. An incomplete collection preserves existing jobs and reports `partial`. Unexpected errors or incomplete collections fail the workflow after publishing safe status. No response bodies or credentials enter the feed.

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

Each job card always offers **View post** to the Eight5 detail page. A separate **Apply** action appears when Eight5 supplies a safe outbound link; that destination may be an announcement with its own application button. The collector does not visit downstream pages.

## Learn the issue-to-release workflow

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

Permanent origin branches are **main**, **dev**, and **job-data**. Keep at most one temporary issue branch there while its PR is active, and remove it after merge. Local work branches may remain. Never commit credentials; local environment files, Vercel metadata, and verification caches are ignored.

This batch demonstrates the process: [date issue #7](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/7) → [PR #11](https://github.com/Ashfaq-Riyaldeen/job-finder/pull/11); [role issue #8](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/8) → [PR #12](https://github.com/Ashfaq-Riyaldeen/job-finder/pull/12); [link issue #9](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/9) → [PR #13](https://github.com/Ashfaq-Riyaldeen/job-finder/pull/13). [Documentation issue #10](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/10) tracks this guide; its timeline links the documentation PR and final release evidence.

A real defect found during final review is tracked as [bug #15](https://github.com/Ashfaq-Riyaldeen/job-finder/issues/15): abbreviated senior specialization titles could bypass the senior-only exclusion. This contrasts with the enhancement issues, which change earlier requirements.

## Grouped technology categories

The four tabs combine software_engineering/fullstack, devops/cloud, ml_ai/data_science, and security. Related developer, infrastructure, data/BI and cybersecurity roles are included; senior-only, leadership, internship, teaching, sales and recruitment positions are excluded. Mixed senior/non-senior opportunities remain eligible. Plain titles marked Senior by structured metadata are excluded. Role filters use Associate, Junior, Graduate, and Regular across all groups.

Schema version 2 adds group and source-category memberships, per-source refresh status, and feed updatedAt. lastSuccessfulRefreshAt means the last run where all seven categories completed. Complete categories replace their previous memberships; failed categories retain eligible last-good records. A post found in several categories has one canonical ID and one All-categories card. Detail pages are fetched once per run. If every source fails, jobs and discovery history remain unchanged. The browser still hides expired records. Version-1 software feeds remain readable during migration. No additional cache file or credentials are published.

Daily collection now runs around noon Asia/Colombo (06:30 UTC). GitHub can delay schedules. This update uses PRs only at the owner's request; existing issues and the optional issue-learning guide remain intact. No SMS or alert feature is included.
