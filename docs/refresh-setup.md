# Secure refresh activation and recovery

Vercel schedules `refresh-morning` at 08:15 and `refresh-afternoon` at 15:15 in Asia/Colombo. Both target the private `api/dispatch-refresh` function, using a fifteen-minute Hobby jitter window. Intended publication targets are 09:00 and 16:00. This is a buffered target, not a guarantee against platform delays or provider failures.

## Production credential

Before releasing the scheduler, the repository owner must configure a fine-grained GitHub token. No existing production variable was present during investigation. Do not reuse the CLI's broad login token or put a credential in chat, source control, logs or a VITE_ variable.

1. Open [GitHub fine-grained token creation](https://github.com/settings/personal-access-tokens/new). Use a descriptive name such as Job Finder refresh dispatcher and a ninety-day expiry; renew before expiry.
2. Select resource owner Ashfaq-Riyaldeen and Only select repositories, choosing job-finder.
3. Grant repository Actions: Read and write, Contents: Read-only, and the automatically required Metadata: Read-only. No code-write or account-wide permissions are needed.
4. Store the generated value directly in [Vercel production environment settings](https://vercel.com/ashfaq-riyaldeens-projects/lanka-engineering-jobs/settings/environment-variables), named `GITHUB_REFRESH_TOKEN`. Select Production only and mark it Sensitive. Do not paste its value into the conversation. Report only that it has been saved.

The token is used server-side for the fixed main refresh dispatch and the fixed public job-data reference. Collection still receives only public listing filters; publishing uses GitHub's separate per-job token. The dispatcher is a schedule-only private function with no public invocation URL. Preview invocations cannot trigger collection.

## Verification and cutover

Release the compatible reader, workflow inputs and private dispatcher together, after tests and credential setup. GitHub cron is removed; manual workflow dispatch remains. Verify exactly two active production Vercel schedules and no active Preview schedules. Check that the private function cannot be called through a public route and that the revision endpoint returns only a commit SHA with a sixty-second CDN cache. Never use `vercel curl`, which can create a persistent deployment-protection bypass secret.

Run one controlled refresh, inspect the Vercel dispatch acknowledgement, Actions run and published optional refreshRun metadata, then verify the live browser adopts the new revision without reloading the page. A dispatch acknowledgement is not a completed refresh. Check subsequent real scheduled executions against their targets; a manual smoke test is not proof that tomorrow's schedules ran on time.

## Recovery and diagnostics

- Vercel execution history shows whether dispatch reached GitHub. A missing or expired token fails closed with a generic diagnostic, not a fabricated refresh.
- Actions preflight validates inputs and checks prior target metadata plus up to three bounded pages of main-branch refresh run history. Duplicate automatic targets skip all source requests, even if an earlier attempt failed. Operators can deliberately recover manually.
- For manual recovery, run Refresh job data on main. Leave execution_id empty. An optional target_at can assign the relevant 09:00 or 16:00 target as a canonical UTC timestamp, within the allowed collection/recovery window. Example: 2026-12-20T03:30:00.000Z is 09:00 Sri Lanka. Prior source cooldowns remain enforced.
- The site checks revisions every five minutes while visible, and on focus after a minute. An unchanged revision avoids snapshot downloads. Retry-After and backoff apply to automatic and manual feed checks; eligible last-good data and filters survive errors.
- Inspect actual target/start/completion times and per-source outcomes. A partial update never means every source is fresh. Missing or late publication is labeled on the site. A post count staying the same is not proof that collection failed.

If rollback is needed, restore the previous checked release and its scheduler configuration deliberately; do not enable both scheduling systems together. Keep job-data deployments disabled.
