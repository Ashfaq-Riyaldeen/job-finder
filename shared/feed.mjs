import { GROUPS, SOURCE_GROUPS, jobLevels } from './categories.mjs';
import { classifyRole, ROLE_LABELS } from './roles.mjs';
import { validateMultiFeed, validateMultiStatus } from './feed-v3.mjs';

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
function validateLegacyFeed(feed) {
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
function validateLegacyStatus(status) {
  if (!status || status.schemaVersion !== 1 || status.source !== SOURCE || !isoDate(status.lastAttemptAt)
    || !['success', 'source-unavailable', 'failed', 'partial'].includes(status.outcome)
    || typeof status.message !== 'string') throw new Error('Invalid refresh status');
  return status;
}

export function validateFeed(feed) {
 if(feed?.schemaVersion===3)return validateMultiFeed(feed);
 if(feed?.schemaVersion===1)return validateLegacyFeed(feed);
 if(!feed||feed.schemaVersion!==2||feed.source!==SOURCE||!isoDate(feed.updatedAt)||!(feed.lastSuccessfulRefreshAt===null||isoDate(feed.lastSuccessfulRefreshAt))||!Array.isArray(feed.jobs))throw new Error('Invalid grouped feed');
 const ids=new Set();
 for(const job of feed.jobs){
  if(!job||typeof job.title!=='string'||!job.title.trim()||typeof job.company!=='string'||!isoDate(job.firstSeenAt)||!isoDate(job.postedAt)||job.id!==canonicalListing(job.listingUrl)||ids.has(job.id)||!Array.isArray(job.groups)||!job.groups.length||job.groups.some(g=>!(g in GROUPS))||!Array.isArray(job.sourceCategories)||!job.sourceCategories.length||job.sourceCategories.some(c=>!(c in SOURCE_GROUPS))||JSON.stringify([...new Set(job.sourceCategories.map(c=>SOURCE_GROUPS[c]))].sort())!==JSON.stringify([...job.groups].sort())||!Array.isArray(job.levels)||!job.levels.length||JSON.stringify([...job.levels].sort())!==JSON.stringify(jobLevels(job).sort())||(job.applyUrl!=null&&!safeUrl(job.applyUrl))||['location','employmentType','seniority'].some(k=>job[k]!=null&&typeof job[k]!=='string'))throw new Error('Invalid grouped job');
  ids.add(job.id);
 }
 return feed;
}
export function validateStatus(status){
 if(status?.schemaVersion===3)return validateMultiStatus(status);
 if(status?.schemaVersion===1)return validateLegacyStatus(status);
 if(!status||status.schemaVersion!==2||status.source!==SOURCE||!isoDate(status.lastAttemptAt)||!['success','partial','failed'].includes(status.outcome)||typeof status.message!=='string'||!status.categories)throw new Error('Invalid grouped status');
 for(const key of Object.keys(SOURCE_GROUPS)){const c=status.categories[key];if(!c||!['success','partial','failed','not-attempted'].includes(c.outcome)||!isoDate(c.lastAttemptAt)||!(c.lastSuccessfulRefreshAt===null||isoDate(c.lastSuccessfulRefreshAt))||typeof c.message!=='string')throw new Error('Invalid category status');}
 return status;
}
