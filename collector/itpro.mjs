import { load } from 'cheerio';
import { ITPRO_CATEGORIES, STREAMS, groupsFor, cleanListing, listingIdentity } from '../shared/sources.mjs';
import { isRecentPosting, postingDate } from '../shared/eligibility.mjs';
import { safeUrl } from '../shared/feed.mjs';
import { createSourceTransport } from './source-transport.mjs';

const clean = value => String(value || '').replace(/\s+/g, ' ').trim();
export function parseItproFeed(html) {
  const $ = load(html, { xml: true });
  if ($('rss>channel').length !== 1 || !$('channel>title').text().includes('ITPro.lk')) throw new Error('Invalid ITPro feed');
  const items = $('item').map((_, element) => {
    const item = $(element), listingUrl = cleanListing(item.find('link').text());
    if (listingIdentity(listingUrl).source !== 'itpro') throw new Error('Unexpected feed link');
    const company = clean(item.children().filter((_, e) => e.tagName === 'dc:creator').text());
    let title = clean(item.find('title').text());
    if (company && title.endsWith(` at ${company}`)) title = title.slice(0, -(company.length + 4));
    const date = Date.parse(item.find('pubDate').text());
    if (!title || !Number.isFinite(date)) throw new Error('Missing feed identity or date');
    return { title, company, listingUrl, postedAt: new Date(date).toISOString() };
  }).get();
  if (new Set(items.map(item => listingIdentity(item.listingUrl).id)).size !== items.length) throw new Error('Duplicate feed identity');
  return items;
}
export function parseItproDetail(html, expectedUrl) {
  const $ = load(html), objects = [];
  function visit(value) {
    if (Array.isArray(value)) return value.forEach(visit);
    if (!value || typeof value !== 'object') return;
    if ([].concat(value['@type']).includes('JobPosting')) objects.push(value);
    if (value['@graph']) visit(value['@graph']);
  }
  $('script[type="application/ld+json"]').each((_, e) => visit(JSON.parse($(e).text())));
  if (objects.length !== 1) throw new Error('Missing JobPosting');
  const data = objects[0], canonical = $('link[rel=canonical]').attr('href');
  if (!canonical || listingIdentity(canonical).id !== listingIdentity(expectedUrl).id || !clean(data.title) || !postingDate(data.datePosted)) throw new Error('Invalid detail identity or posting date');
  const address = data.jobLocation?.address;
  const country = address?.addressCountry?.name || address?.addressCountry;
  const remoteCountries = [].concat(data.applicantLocationRequirements || []).map(value => value.name || value.addressCountry || '');
  const sriLanka = /^(?:LK|Sri Lanka)$/i;
  const remote = data.jobLocationType === 'TELECOMMUTE';
  // ITPro's published platform requirements explicitly limit jobs to applicants able to work in Sri Lanka.
  const sriLankaEligible = remote ? remoteCountries.some(value => sriLanka.test(value)) : !country || sriLanka.test(country);
  const result = { title: clean(data.title), company: clean(data.hiringOrganization?.name), listingUrl: cleanListing(canonical), postedAt: data.datePosted, sriLankaEligible };
  if (data.validThrough && postingDate(data.validThrough)) result.closesOn = postingDate(data.validThrough);
  if (data.employmentType) result.employmentType = [].concat(data.employmentType).map(type => clean(type).toLowerCase().replaceAll('_', '-')).join(' / ');
  const location = remote ? 'Remote · Sri Lanka' : clean([address?.addressLocality, address?.addressRegion].filter(Boolean).join(', '));
  if (location) result.location = location;
  const target = $('a[href]').filter((_, e) => /^Apply\b/i.test(clean($(e).text()))).map((_, e) => $(e).attr('href')).get().find(url => safeUrl(url));
  if (target) result.applyUrl = target;
  return result;
}
async function categoryLinks(request, category) {
  const start = `https://itpro.lk/jobs/${category}/`, queue = [start], visited = new Set(), jobs = new Set();
  while (queue.length) {
    const url = queue.shift(); if (visited.has(url)) continue;
    if (visited.size >= 10) throw new Error('Pagination budget exceeded');
    visited.add(url);
    const $ = load(await (await request(url)).text());
    if (!$('h1').text().includes('Jobs')) throw new Error('Changed category page');
    $('a[href]').each((_, e) => {
      const target = new URL($(e).attr('href'), start);
      if (target.origin !== 'https://itpro.lk') return;
      if (/^\/job\/\d+\/[a-z0-9-]+\/$/i.test(target.pathname)) jobs.add(cleanListing(target.href));
      if (target.pathname === new URL(start).pathname && target.search && [...target.searchParams].every(([key, value]) => ['p', 'page'].includes(key) && /^\d+$/.test(value))) queue.push(target.href);
    });
  }
  return [...jobs];
}
export async function collectItpro({ request = createSourceTransport('itpro'), now = Date.now(), categories = ITPRO_CATEGORIES } = {}) {
  const streams = {}, details = new Map();
  const detail = async url => {
    const id = listingIdentity(url).id;
    if (!details.has(id)) details.set(id, parseItproDetail(await (await request(url)).text(), url));
    return details.get(id);
  };
  for (const category of categories) {
    const key = `itpro/${category}`, allowed = STREAMS[key].groups;
    try {
      const feed = parseItproFeed(await (await request(`https://itpro.lk/rss/${category}/`)).text());
      const dates = feed.map(item => Date.parse(item.postedAt));
      if (dates.some((date, index) => index && date > dates[index - 1])) throw new Error('Unordered RSS feed');
      // RSS is capped at 25. If it does not reach the cutoff, exhaust public category pagination.
      const truncated = feed.length >= 25 && feed.every(item => isRecentPosting(item.postedAt, now));
      const candidates = truncated ? (await categoryLinks(request, category)).map(listingUrl => ({ listingUrl })) : feed.filter(item => isRecentPosting(item.postedAt, now) && groupsFor(item, allowed).length);
      const items = [], observations = [];
      for (const candidate of candidates) {
        const item = await detail(candidate.listingUrl); observations.push(item);
        if (item.sriLankaEligible && groupsFor(item, allowed).length && isRecentPosting(item.postedAt, now) && (!item.closesOn || item.closesOn >= postingDate(new Date(now).toISOString()))) items.push(item);
      }
      streams[key] = { outcome: 'success', complete: true, items, observations };
    } catch (error) { streams[key] = { outcome: 'partial', complete: false, items: [], ...(error.code === 'SOURCE_CHALLENGE' ? { reason: 'security-challenge' } : {}) }; }
  }
  return streams;
}
