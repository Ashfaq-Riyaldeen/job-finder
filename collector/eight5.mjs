import { load } from 'cheerio';
import { canonicalListing, isoDate, safeUrl, SOURCE_URL } from '../shared/feed.mjs';
import { classifyRole } from '../shared/roles.mjs';
import { eligibleLevels } from '../shared/eligibility.mjs';
import { createTransport } from './transport.mjs';

export const SOURCE_UNAVAILABLE_REASON = 'Eight5 is currently unavailable. The last good feed has been preserved.';
const clean = value => value.replace(/\s+/g, ' ').trim();
const employment = /^(?:full[ _-]?time|part[ _-]?time|contract|temporary|intern(?:ship)?|freelance|volunteer)$/i;

export function parseCategoryPage(html) {
  const $ = load(html);
  const heading = clean($('h1').text()).match(/^([\d,]+) active jobs found$/i);
  if (!heading) throw new Error('Category structure changed');
  const total = Number(heading[1].replaceAll(',', ''));
  const items = [];
  $('article').each((_, element) => {
    const card = $(element);
    const links = card.find('a[href]').filter((_, a) => /^\/jobs\/[a-zA-Z0-9-]+\/?$/.test($(a).attr('href') || ''));
    if (links.length !== 1) throw new Error('Malformed listing card');
    const link = links.first();
    const title = clean(link.text());
    const company = clean(link.parent().find('span.font-bold').first().text());
    if (!title || !company) throw new Error('Missing listing identity');
    const badges = card.find('span.rounded-full').map((_, span) => clean($(span).text())).get();
    const employmentType = badges.find(value => employment.test(value));
    const locations = badges.filter(value => !employment.test(value) && !/^(?:entry|junior|mid(?: level)?|senior|lead|manager|director|executive)(?:\s|\(|$)/i.test(value));
    const item = { title, company, listingUrl: canonicalListing(new URL(link.attr('href'), SOURCE_URL).href) };
    if (employmentType) item.employmentType = employmentType;
    if (locations.length) item.location = locations.join(' · ');
    items.push(item);
  });
  if (new Set(items.map(item => item.listingUrl)).size !== items.length || items.length > total) throw new Error('Inconsistent listing count');
  const hasMore = $('button').toArray().some(button => /^Load more\b/i.test(clean($(button).text())));
  if (total > 0 && !items.length) throw new Error('Missing listing cards');
  return { total, items, hasMore };
}

export function parseDetailPage(html, listingUrl, expectedTitle) {
  const $ = load(html);
  const objects = [];
  function visit(value) {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;
    if (value['@type'] === 'JobPosting' || (Array.isArray(value['@type']) && value['@type'].includes('JobPosting'))) objects.push(value);
    if (value['@graph']) visit(value['@graph']);
  }
  $('script[type="application/ld+json"]').each((_, script) => visit(JSON.parse($(script).text())));
  if (objects.length !== 1) throw new Error('Missing or ambiguous JobPosting');
  const data = objects[0];
  if (canonicalListing(data.url) !== listingUrl || clean(data.title || '') !== clean(expectedTitle)) throw new Error('Detail identity changed');
  const result = {};
  if (data.datePosted != null) {
    if (!isoDate(data.datePosted)) throw new Error('Invalid source date');
    result.postedAt = data.datePosted;
  }
  if (data.employmentType != null) {
    const types = Array.isArray(data.employmentType) ? data.employmentType : [data.employmentType];
    if (types.some(type => typeof type !== 'string')) throw new Error('Invalid source employment type');
    result.employmentType = types.map(type => type.toLowerCase().replaceAll('_', '-')).join(' / ');
  }
  const targets = $('a[href]').filter((_, link) => /^Apply\b/i.test(clean($(link).text()))).map((_, link) => $(link).attr('href')).get();
  const target = targets.find(url => safeUrl(url));
  if (target) result.applyUrl = target;
  return result;
}

export async function collectEight5({ request = createTransport() } = {}) {
  let stage = 'category enumeration';
  try {
    const read = async url => parseCategoryPage(await (await request(url)).text());
    const first = await read(SOURCE_URL);
    let snapshot = first;
    const pageSize = first.items.length;
    const pageUrl = total => `${SOURCE_URL}&page=${Math.max(1, Math.ceil(total / pageSize))}`;
    if (first.hasMore || first.items.length !== first.total) snapshot = await read(pageUrl(first.total));
    if (snapshot.hasMore || snapshot.items.length !== snapshot.total) return { outcome: 'partial', complete: false, items: [] };
    const items = [];
    stage = 'eligible listing details';
    for (const item of snapshot.items) {
      if (!eligibleLevels(classifyRole(item.title, item.employmentType || '')).length) continue;
      const details = parseDetailPage(await (await request(item.listingUrl)).text(), item.listingUrl, item.title);
      const enriched = { ...item, ...details };
      if (eligibleLevels(classifyRole(enriched.title, enriched.employmentType || '')).length) items.push(enriched);
    }
    stage = 'final snapshot verification';
    const final = await read(snapshot.total ? pageUrl(snapshot.total) : SOURCE_URL);
    if (final.hasMore || final.total !== snapshot.total || final.items.length !== snapshot.items.length
      || JSON.stringify(final.items) !== JSON.stringify(snapshot.items)) return { outcome: 'partial', complete: false, items: [] };
    return { outcome: 'success', complete: true, items };
  } catch {
    // Fixed diagnostic stages never contain response text, contact data or secrets.
    console.error(`Eight5 collection incomplete at ${stage}`);
    return { outcome: 'partial', complete: false, items: [] };
  }
}
