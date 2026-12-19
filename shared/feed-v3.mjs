import { STREAMS, BASE_STREAMS, PROVIDERS, RETIRED_PROVIDERS, groupsFor, recordKey, originalKey, resolvedKey, cleanListing } from './sources.mjs';
import { categoryLevels } from './categories.mjs';
import { postingDate, isRecentPosting } from './eligibility.mjs';
import { validateRefreshRun } from './refresh-schedule.mjs';

const iso = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value));
const url = value => { try { const u = new URL(value); return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password; } catch { return false; } };
const same = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const recordFields = ['source', 'listingUrl', 'sourceCategories', 'title', 'company', 'firstSeenAt', 'postedOn', 'postedAt', 'location', 'employmentType', 'seniority', 'applyUrl'];
export function recordGroups(record) {
  return groupsFor(record, [...new Set(record.sourceCategories.flatMap(key => STREAMS[key].groups))]);
}
export function validateRecord(record, updatedAt) {
  if (!record || Object.keys(record).some(key => !recordFields.includes(key)) || !PROVIDERS[record.source]?.active || !iso(record.firstSeenAt)
    || typeof record.title !== 'string' || !record.title.trim() || typeof record.company !== 'string'
    || !Array.isArray(record.sourceCategories) || !record.sourceCategories.length || new Set(record.sourceCategories).size !== record.sourceCategories.length
    || record.sourceCategories.some(key => STREAMS[key]?.source !== record.source)
    || (['greenhouse','lever','smartrecruiters','workday'].includes(record.source) && record.sourceCategories.some(key=>recordKey(record).split(':')[1]!==STREAMS[key].category))
    || !postingDate(record.postedOn) || record.postedOn.length !== 10 || !isRecentPosting(record.postedAt || record.postedOn, Date.parse(updatedAt))
    || (record.postedAt != null && (!iso(record.postedAt) || postingDate(record.postedAt) !== record.postedOn))
    || (record.applyUrl != null && !url(record.applyUrl)) || ['location','employmentType','seniority'].some(key => record[key] != null && typeof record[key] !== 'string')
    || cleanListing(record.listingUrl) !== record.listingUrl || recordKey(record).split(':')[0] !== record.source || !recordGroups(record).length) throw new Error('Invalid source record');
  return record;
}
export function primaryRecord(records) {
  const rank = {workday:-1,greenhouse:-1,lever:-1,smartrecruiters:-1,topjobs:0,itpro:1,eight5:2};
  return [...records].sort((a,b) => Number(recordKey(b) === originalKey(b)) - Number(recordKey(a) === originalKey(a)) || (rank[a.source]??3)-(rank[b.source]??3) || a.listingUrl.localeCompare(b.listingUrl))[0];
}
export function makeJob(records) {
  const primary = primaryRecord(records), groups = groupsFor(primary,[...new Set(records.flatMap(recordGroups))]).sort();
  const levels = [...new Set(groups.flatMap(group => categoryLevels(primary.title, primary.employmentType || '', group, primary.seniority || '')))].sort();
  return { ...Object.fromEntries(Object.entries(primary).filter(([key]) => !['sourceCategories'].includes(key))), id: resolvedKey(primary,records), firstSeenAt: records.map(r => r.firstSeenAt).sort((a,b)=>Date.parse(a)-Date.parse(b))[0], groups, levels, sourceRecords: [...records].sort((a,b)=>recordKey(a).localeCompare(recordKey(b))) };
}
export function validateMultiFeed(feed) {
  if (!feed || feed.schemaVersion !== 3 || feed.source !== 'multiple' || !iso(feed.updatedAt) || !(feed.lastSuccessfulRefreshAt === null || iso(feed.lastSuccessfulRefreshAt)) || !Array.isArray(feed.jobs)) throw new Error('Invalid multi-source feed');
  const ids = new Set(), records = new Set();
  for (const job of feed.jobs) {
    if (!job || !Array.isArray(job.sourceRecords) || !job.sourceRecords.length || ids.has(job.id)) throw new Error('Invalid multi-source job');
    for (const record of job.sourceRecords) {
      validateRecord(record, feed.updatedAt);
      if (records.has(recordKey(record)) || resolvedKey(record,job.sourceRecords) !== job.id) throw new Error('Duplicate source record');
      records.add(recordKey(record));
    }
    const expected = makeJob(job.sourceRecords);
    if (!same(job.groups || [], expected.groups) || !same(job.levels || [], expected.levels) || Object.keys(job).length !== Object.keys(expected).length || Object.keys(expected).some(key => JSON.stringify(job[key]) !== JSON.stringify(expected[key]))) throw new Error('Inconsistent job metadata');
    ids.add(job.id);
  }
  return feed;
}
export function validateMultiStatus(status) {
  if (!status || status.schemaVersion !== 3 || status.source !== 'multiple' || !iso(status.lastAttemptAt) || !['success','partial','failed'].includes(status.outcome) || typeof status.message !== 'string' || !status.streams || !status.providers) throw new Error('Invalid multi-source status');
  if(BASE_STREAMS.some(key=>!status.streams[key])||Object.keys(status.streams).some(key=>!STREAMS[key]))throw new Error('Invalid source streams');
  if(status.refreshRun != null)validateRefreshRun(status.refreshRun,status.lastAttemptAt);
  for (const key of Object.keys(status.streams)) {
    const stream = status.streams[key];
    if (!stream || !['success','partial','failed','pending'].includes(stream.outcome) || !iso(stream.lastAttemptAt) || !(stream.lastSuccessfulRefreshAt === null || iso(stream.lastSuccessfulRefreshAt)) || typeof stream.message !== 'string') throw new Error('Invalid source freshness');
    if(stream.nextAllowedAt != null && (!['rooster/technology','xpressjobs/technology','jobnest/technology','workday/sysco','workday/lseg'].includes(key) || !iso(stream.nextAllowedAt)))throw new Error('Invalid source cooldown');
  }
  for (const [key,state] of Object.entries(status.providers)) if((!PROVIDERS[key]&&!(RETIRED_PROVIDERS.includes(key)&&state.active===false))||typeof state.active!=='boolean'||state.message!=null&&typeof state.message!=='string')throw new Error('Invalid provider status');
  if(['eight5','itpro','topjobs','rooster'].some(key=>!status.providers[key]))throw new Error('Missing provider status');
  return status;
}
export function validateLedger(ledger) {
  if (!ledger || ledger.schemaVersion !== 3 || !ledger.entries || Array.isArray(ledger.entries)) throw new Error('Invalid seen ledger');
  for (const [id, value] of Object.entries(ledger.entries)) if (!PROVIDERS[id.split(':')[0]]?.active || !/^[a-z0-9]+:[\w.-]+(?::[\w-]+)?$/.test(id) || !iso(value?.firstSeenAt) || !postingDate(value.postedOn) || value.postedOn.length !== 10 || Object.keys(value).some(key => !['firstSeenAt', 'postedOn'].includes(key))) throw new Error('Invalid seen entry');
  return ledger;
}
