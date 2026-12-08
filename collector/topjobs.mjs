import { load } from 'cheerio';
import { cleanListing, groupsFor } from '../shared/sources.mjs';
import { isRecentPosting, postingDate } from '../shared/eligibility.mjs';
import { safeUrl } from '../shared/feed.mjs';
import { createSourceTransport } from './source-transport.mjs';

export const TOPJOBS_URL = 'https://www.topjobs.lk/applicant/vacancybyfunctionalarea.jsp?FA=SDQ&jst=OPEN';
const clean = text => String(text || '').replace(/\s+/g, ' ').trim();
const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function topjobsDate(text) {
  const match = clean(text).match(/^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun) ([A-Z][a-z]{2}) (\d{1,2}) (\d{4})$/);
  if (!match || !months.includes(match[1])) throw new Error('Invalid opening date');
  const date = `${match[3]}-${String(months.indexOf(match[1]) + 1).padStart(2,'0')}-${match[2].padStart(2,'0')}`;
  if (!postingDate(date)) throw new Error('Invalid opening date');
  return date;
}
export function parseTopjobsPage(html) {
  const $ = load(html), rows = $('tr[id]').filter((_, e) => /^tr\d+$/.test($(e).attr('id')));
  const body = $('body').text();
  if (!$('title').text().includes('Vacancy Browse')) throw new Error('Missing vacancy table');
  if (!rows.length && /\(0\)\s*Jobs/.test(body)) return [];
  if (!rows.length) throw new Error('Missing vacancy table');
  // This public category currently exposes a single page. Stop safely if its paging contract changes.
  const pages = body.match(/(\d+)\s*page\(s\)/);
  if (!pages || Number(pages[1]) !== 1) throw new Error('Unsupported TopJobs pagination');
  const items = rows.map((_, e) => {
    const row = $(e), cells = row.children('td');
    const args = (row.attr('onclick') || '').match(/^createAlert\('\d+','([\w-]+)','(\d+)','([\w-]+)'/);
    const title = clean(row.find('h2').text()), company = clean(row.find('h1').text());
    if (!args || cells.length !== 7 || !title || !company) throw new Error('Malformed vacancy');
    const url = new URL('https://www.topjobs.lk/employer/JobAdvertismentServlet');
    url.searchParams.set('jc', args[2]); url.searchParams.set('ac', args[1]); url.searchParams.set('ec', args[3]);
    url.searchParams.set('rid', row.attr('id').slice(2)); url.searchParams.set('pg','applicant/vacancybyfunctionalarea.jsp');
    const location = clean(cells.eq(6).text());
    // Explicit Sri Lankan town metadata is required; ambiguous foreign/remote records are excluded.
    const local = /\b(?:sri lanka|colombo|gampaha|kalutara|kandy|matale|nuwara eliya|galle|matara|hambantota|jaffna|kilinochchi|mannar|vavuniya|mullaitivu|batticaloa|ampara|trincomalee|kurunegala|puttalam|anuradhapura|polonnaruwa|badulla|monaragala|ratnapura|kegalle|dehiwala|nugegoda|maharagama|malabe|kaduwela|kadawatha|kadawata|wattala|moratuwa|panadura|horana|peliyagoda|kelaniya|katunayake|negombo|nawala|rajagiriya|battaramulla|thalawathugoda|pannipitiya|mount lavinia|boralesgamuwa|borella|athurugiriya|biyagama|seeduwa|ragama|thulhiriya|embilipitiya)\b/i.test(location);
    const foreign = /\b(?:foreign|overseas|india|dubai|singapore|australia|canada|united kingdom|united states|remote)\b/i.test(location);
    return { title, company, listingUrl: cleanListing(url.href), postedOn: topjobsDate(cells.eq(4).text()), closesOn: topjobsDate(cells.eq(5).text()), ...(location ? { location } : {}), sriLankaEligible: local && !foreign };
  }).get();
  const refs = items.map(item => new URL(item.listingUrl).searchParams.get('jc'));
  if (new Set(refs).size !== refs.length) throw new Error('Conflicting vacancy IDs');
  return items;
}
export function parseTopjobsDetail(html, expectedTitle) {
  const $ = load(html);
  // The browse table appends a vacancy count such as (1), while the detail title omits it.
  const designation = value => clean(value).replace(/\s*\(\d+\)$/, '');
  if (!$('h1,h2,h3').toArray().some(e => designation($(e).text()) === designation(expectedTitle))) throw new Error('Detail identity changed');
  const result = {};
  const apply = $('a[href]').filter((_, e) => /^Apply\b/i.test(clean($(e).text()))).map((_, e) => $(e).attr('href')).get().find(url => safeUrl(url));
  if (apply) result.applyUrl = apply;
  return result;
}
export async function collectTopjobs({ request = createSourceTransport('topjobs'), now = Date.now(), diagnostic = () => {} } = {}) {
  let stage = 'listing enumeration';
  try {
    const observations = parseTopjobsPage(await (await request(TOPJOBS_URL)).text()), items = [];
    const eligible = item => item.sriLankaEligible && groupsFor(item).length && isRecentPosting(item.postedOn, now) && item.closesOn >= postingDate(new Date(now).toISOString());
    stage = 'listing detail';
    for (const item of observations) {
      if (!eligible(item)) continue;
      diagnostic('checking detail',new URL(item.listingUrl).searchParams.get('jc'));
      const details = parseTopjobsDetail(await (await request(item.listingUrl)).text(), item.title);
      items.push({ ...item, ...details });
    }
    stage = 'snapshot verification';
    const final = parseTopjobsPage(await (await request(TOPJOBS_URL)).text());
    const snapshot = records => records.map(({ listingUrl, ...record }) => ({ ...record, ref: new URL(listingUrl).searchParams.get('jc') })).sort((a,b)=>a.ref.localeCompare(b.ref));
    if (JSON.stringify(snapshot(final.filter(eligible))) !== JSON.stringify(snapshot(observations.filter(eligible)))) throw new Error('Vacancies changed during collection');
    return { 'topjobs/software': { outcome: 'success', complete: true, items, observations } };
  } catch (error) { diagnostic('incomplete',stage); return { 'topjobs/software': { outcome: 'partial', complete: false, items: [], ...(error.code === 'SOURCE_CHALLENGE' ? { reason: 'security-challenge' } : {}) } }; }
}
