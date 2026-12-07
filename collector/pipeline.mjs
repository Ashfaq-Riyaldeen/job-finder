import { classifyRole } from '../shared/roles.mjs';
import { isRecentPosting, eligibleJobLevels } from '../shared/eligibility.mjs';
import { canonicalListing, emptyFeed, isoDate, safeUrl, validateFeed } from '../shared/feed.mjs';

export function reconcile(previous, ledger, result, now) {
  validateFeed(previous);
  if (!isoDate(now)) throw new Error('Invalid refresh timestamp');
  if (!ledger || Object.values(ledger).some(value => !isoDate(value))) throw new Error('Invalid first-seen ledger');
  if (!result || result.complete !== true || result.outcome !== 'success' || !Array.isArray(result.items)) throw new Error('Incomplete collection');
  const nextLedger = { ...ledger };
  const jobs = new Map();
  for (const item of result.items) {
    if (!item || typeof item.title !== 'string' || !item.title.trim() || typeof item.listingUrl !== 'string') throw new Error('Malformed source record');
    const listingUrl = canonicalListing(item.listingUrl);
    const levels = classifyRole(item.title, item.employmentType || '');
    if (!eligibleJobLevels(item.title, item.employmentType || '').length) continue;
    if (item.company != null && typeof item.company !== 'string') throw new Error('Malformed company');
    if (item.postedAt != null && !isoDate(item.postedAt)) throw new Error('Malformed posting date');
    if (item.applyUrl != null && !safeUrl(item.applyUrl)) throw new Error('Unsafe application link');
    if (!isRecentPosting(item.postedAt, Date.parse(now))) continue;
    const id = listingUrl;
    const old = previous.jobs.find(job => job.id === id);
    const firstSeenAt = nextLedger[id] || old?.firstSeenAt || now;
    nextLedger[id] = firstSeenAt;
    // Explicit allowlist: never copy descriptions, logos, contact data, or arbitrary source keys.
    const job = { id, title: item.title.trim(), company: item.company?.trim() || '', levels, listingUrl, firstSeenAt };
    for (const key of ['location', 'employmentType', 'postedAt', 'applyUrl']) if (item[key] != null) job[key] = item[key];
    if (jobs.has(id) && JSON.stringify({ ...jobs.get(id), firstSeenAt: null }) !== JSON.stringify({ ...job, firstSeenAt: null })) throw new Error('Conflicting duplicate source records');
    jobs.set(id, job);
  }
  const feed = { ...emptyFeed(), lastSuccessfulRefreshAt: now, jobs: [...jobs.values()].sort((a, b) => Date.parse(b.postedAt) - Date.parse(a.postedAt) || a.id.localeCompare(b.id)) };
  return { feed: validateFeed(feed), ledger: nextLedger };
}

// A future permitted adapter can inject a page parser without changing the transaction rules.
export async function collectPages(fetchPage, start, { maxPages = 100 } = {}) {
  const visited = new Set();
  const items = [];
  let cursor = start;
  while (cursor != null) {
    if (visited.has(cursor) || visited.size >= maxPages) throw new Error('Incomplete pagination');
    visited.add(cursor);
    const page = await fetchPage(cursor);
    if (!page || !Array.isArray(page.items) || typeof page.complete !== 'boolean') throw new Error('Malformed page');
    items.push(...page.items);
    if (page.complete) {
      if (page.next != null || (page.total != null && page.total !== items.length)) throw new Error('Inconsistent completion');
      return { outcome: 'success', complete: true, items };
    }
    if (page.next == null || page.items.length === 0) throw new Error('Incomplete pagination');
    cursor = page.next;
  }
  throw new Error('No complete page');
}
