import { GROUPS, SOURCE_GROUPS, categoryLevels } from './categories.mjs';

export const PROVIDERS = {
  eight5: { label: 'Eight5', url: 'https://eight5.lk/jobs', active: true },
  itpro: { label: 'ITPro', url: 'https://itpro.lk/', active: true },
  topjobs: { label: 'TopJobs', url: 'https://www.topjobs.lk/', active: true },
  rooster: { label: 'Rooster', url: 'https://rooster.jobs/', active: false, reason: 'Pending: a reliable publication date and timezone have not been verified.' },
};
export const ITPRO_CATEGORIES = ['software-engineering', 'web-development', 'information-technology', 'devops-cloud', 'ai-and-data'];
export const STREAMS = {
  ...Object.fromEntries(Object.entries(SOURCE_GROUPS).map(([key, group]) => [`eight5/${key}`, { source: 'eight5', category: key, groups: [group] }])),
  ...Object.fromEntries(ITPRO_CATEGORIES.map(key => [`itpro/${key}`, { source: 'itpro', category: key, groups: key === 'software-engineering' || key === 'web-development' ? ['engineering'] : key === 'ai-and-data' ? ['ai_data'] : ['devops_cloud', 'security'] }])),
  'topjobs/software': { source: 'topjobs', category: 'software', groups: Object.keys(GROUPS) },
};
export function groupsFor(item, groups = Object.keys(GROUPS)) {
  return groups.filter(group => categoryLevels(item.title, item.employmentType || '', group, item.seniority || '').length);
}
export function listingIdentity(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.username || url.password || /%|\\|;/.test(url.pathname)) throw new Error('Unsafe listing');
  let match;
  if (url.hostname === 'eight5.lk' && (match = url.pathname.match(/^\/jobs\/([\w-]+)\/?$/))) return { source: 'eight5', id: `eight5:${match[1]}` };
  if (url.hostname === 'itpro.lk' && (match = url.pathname.match(/^\/job\/(\d+)\/(?:[a-zA-Z0-9-]+\/?)?$/))) return { source: 'itpro', id: `itpro:${Number(match[1])}` };
  if (['topjobs.lk', 'www.topjobs.lk'].includes(url.hostname) && /^\/employer\/(?:JobAdvertismentServlet|advertismentpreview\.jsp)$/.test(url.pathname) && /^\d+$/.test(url.searchParams.get('jc') || '')) return { source: 'topjobs', id: `topjobs:${Number(url.searchParams.get('jc'))}` };
  if (url.hostname === 'rooster.jobs' && (match = url.pathname.match(/^\/jobs\/(\d+)\/?$/))) return { source: 'rooster', id: `rooster:${Number(match[1])}` };
  throw new Error('Unsupported listing');
}
export function cleanListing(value) {
  const identity = listingIdentity(value);
  const url = new URL(value);
  url.hash = '';
  if (identity.source === 'topjobs') {
    const keep = ['jc', 'ac', 'ec', 'rid', 'pg'];
    for (const key of [...url.searchParams.keys()]) if (!keep.includes(key)) url.searchParams.delete(key);
    for (const key of ['ac', 'ec', 'rid']) if (url.searchParams.has(key) && !/^[\w-]+$/.test(url.searchParams.get(key))) throw new Error('Unsafe listing parameter');
    if (url.searchParams.has('pg') && url.searchParams.get('pg') !== 'applicant/vacancybyfunctionalarea.jsp') throw new Error('Unsafe listing context');
    url.hostname = 'www.topjobs.lk';
  } else url.search = '';
  return url.href;
}
export function recordKey(record) { return listingIdentity(record.listingUrl).id; }
export function originalKey(record) {
  try { return listingIdentity(record.applyUrl).id; } catch { return recordKey(record); }
}
export function resolvedKey(record, records) {
  const byKey = new Map(records.map(value => [recordKey(value), value]));
  const visited = new Set(); let key = recordKey(record);
  while (byKey.has(key) && !visited.has(key)) {
    visited.add(key); const next = originalKey(byKey.get(key));
    if (next === key) return key;
    key = next;
  }
  return visited.has(key) ? [...visited].sort()[0] : key;
}
