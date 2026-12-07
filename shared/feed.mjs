import { classifyRole, ROLE_LABELS } from './roles.mjs';

export const SOURCE = 'eight5';
export const SOURCE_URL = 'https://eight5.lk/jobs?category=software_engineering&posted=week';
export function isoDate(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value));
}
export function safeUrl(value) {
  try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) && !u.username && !u.password; } catch { return false; }
}
export function canonicalListing(value) {
  if (!safeUrl(value)) throw new Error('Invalid listing URL');
  const url = new URL(value);
  if (url.origin !== 'https://eight5.lk' || !/^\/jobs\/[a-zA-Z0-9-]+\/?$/.test(url.pathname)) throw new Error('Invalid Eight5 listing URL');
  return `${url.origin}${url.pathname.replace(/\/$/, '')}`;
}
export function emptyFeed() { return { schemaVersion: 1, source: SOURCE, lastSuccessfulRefreshAt: null, jobs: [] }; }
export function validateFeed(feed) {
  if (!feed || feed.schemaVersion !== 1 || feed.source !== SOURCE || !Array.isArray(feed.jobs)
    || !(feed.lastSuccessfulRefreshAt === null || isoDate(feed.lastSuccessfulRefreshAt))) throw new Error('Invalid job feed');
  const ids = new Set();
  for (const job of feed.jobs) {
    if (!job || typeof job.id !== 'string' || ids.has(job.id) || typeof job.title !== 'string' || !job.title.trim()
      || typeof job.company !== 'string' || !isoDate(job.firstSeenAt) || canonicalListing(job.listingUrl) !== job.listingUrl
      || !Array.isArray(job.levels) || !job.levels.length || job.levels.some(r => !(r in ROLE_LABELS))
      || JSON.stringify(job.levels) !== JSON.stringify(classifyRole(job.title, job.employmentType || ''))
      || (job.applyUrl != null && !safeUrl(job.applyUrl)) || (job.postedAt != null && !isoDate(job.postedAt))
      || ['location', 'employmentType'].some(k => job[k] != null && typeof job[k] !== 'string')) throw new Error('Invalid job record');
    ids.add(job.id);
  }
  if (!feed.lastSuccessfulRefreshAt && feed.jobs.length) throw new Error('Jobs require a successful refresh');
  return feed;
}
export function validateStatus(status) {
  if (!status || status.schemaVersion !== 1 || status.source !== SOURCE || !isoDate(status.lastAttemptAt)
    || !['success', 'source-unavailable', 'failed', 'partial'].includes(status.outcome)
    || typeof status.message !== 'string') throw new Error('Invalid refresh status');
  return status;
}
