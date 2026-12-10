import { load } from 'cheerio';
import { ITPRO_CATEGORIES, STREAMS, groupsFor, cleanListing, listingIdentity } from '../shared/sources.mjs';
import { isRecentPosting, postingDate } from '../shared/eligibility.mjs';
import { safeUrl } from '../shared/feed.mjs';
import { createItproMcpClient, McpError } from './itpro-mcp.mjs';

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
// Mappings verified against ITPro's public category/type selectors and RSS exports.
export const ITPRO_CATEGORY_IDS = { 21: 'software-engineering', 42: 'web-development', 37: 'information-technology', 44: 'devops-cloud', 18: 'ai-and-data' };
export const ITPRO_WORK_TYPES = { 1: 'full-time', 2: 'part-time', 3: 'freelance', 4: 'internship', 8: 'contract' };
export const ITPRO_SEARCH_TERMS = ['engineer', 'developer', 'analyst', 'scientist', 'consultant', 'specialist', 'administrator', 'sre'];
export function itproPostedAt(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) throw new McpError('MCP_JOB_DATE');
  // created_on matches the source RSS pubDate, which explicitly carries +0530.
  const result = `${value.replace(' ', 'T')}+05:30`;
  if (!postingDate(result)) throw new McpError('MCP_JOB_DATE');
  return result;
}
function jobId(value) {
  const id = Number(value); if (!Number.isSafeInteger(id) || id <= 0) throw new McpError('MCP_JOB_ID'); return id;
}
function employment(value) {
  if (typeof value !== 'string') throw new McpError('MCP_JOB_TYPE');
  const normalized = value.toLowerCase().replace(/[ _-]/g, '');
  const type = Object.values(ITPRO_WORK_TYPES).find(type => type.replaceAll('-', '') === normalized);
  if (!type) throw new McpError('MCP_JOB_TYPE'); return type;
}
export function itproSriLankaLocation(value) {
  if (typeof value !== 'string' || !clean(value)) throw new McpError('MCP_JOB_LOCATION');
  const text = clean(value);
  // ITPro restricts its published opportunities to applicants able to work in Sri Lanka.
  if (/^(?:remote|remote\s*[-/,·]\s*sri lanka|sri lanka\s*[-/,·]\s*remote)$/i.test(text)) return true;
  if (/\b(?:foreign|overseas|india|dubai|singapore|australia|canada|united kingdom|united states|remote|eu only|us only)\b/i.test(text)) return false;
  return /\b(?:sri lanka|colombo|gampaha|kalutara|kandy|matale|nuwara eliya|galle|matara|hambantota|jaffna|kilinochchi|mannar|vavuniya|mullaitivu|batticaloa|ampara|trincomalee|kurunegala|puttalam|anuradhapura|polonnaruwa|badulla|monaragala|ratnapura|kegalle|dehiwala|nugegoda|maharagama|malabe|kaduwela|kadawatha|kadawata|wattala|moratuwa|panadura|horana|peliyagoda|kelaniya|katunayake|negombo|nawala|rajagiriya|battaramulla|thalawathugoda|pannipitiya|mount lavinia|boralesgamuwa|borella|athurugiriya|biyagama|seeduwa|ragama|thulhiriya|embilipitiya)\b/i.test(text);
}
function searchCandidate(row, now) {
  const id = jobId(row?.id);
  if (typeof row.title !== 'string' || !clean(row.title)) throw new McpError('MCP_JOB_TITLE');
  const title = clean(row.title);
  if (!groupsFor({title}).length) return null;
  const postedAt = itproPostedAt(row.created_on);
  if (!isRecentPosting(postedAt, now)) return null;
  const employmentType = employment(row.type);
  if (row.type_var_name != null && employment(row.type_var_name) !== employmentType) throw new McpError('MCP_JOB_TYPE');
  const sriLankaEligible = itproSriLankaLocation(row.location);
  if (!sriLankaEligible || !groupsFor({title,employmentType}).length) return null;
  const listingUrl = cleanListing(row.job_url);
  if (listingIdentity(listingUrl).id !== `itpro:${id}`) throw new McpError('MCP_JOB_ID');
  if (row.company != null && typeof row.company !== 'string') throw new McpError('MCP_JOB_COMPANY');
  return { id, title, company: clean(row.company), listingUrl, postedAt, employmentType, location: clean(row.location), sriLankaEligible };
}
async function search(client, query, now, diagnostic) {
  // Relevance/spotlight ordering is not chronological. Every page must be read.
  for (let attempt = 0; attempt < 2; attempt++) {
    const ids = new Set(), candidates = new Map(); let changed = false;
    for (let page = 1; ; page++) {
      const data = await client.callTool('search_jobs', {query,page,per_page:20});
      if (!Array.isArray(data.jobs) || data.page !== page || typeof data.has_more !== 'boolean' || !Number.isInteger(data.per_page) || data.per_page < 1 || data.jobs.length > data.per_page || data.count !== data.jobs.length || data.has_more && !data.jobs.length) throw new McpError('MCP_PAGINATION');
      for (const row of data.jobs) {
        const id = jobId(row?.id); if (ids.has(id)) { changed = true; break; } ids.add(id);
        const candidate = searchCandidate(row, now); if (candidate) candidates.set(id,candidate);
      }
      diagnostic({stage:'search',query,page,rows:data.jobs.length,candidates:candidates.size});
      if (changed) break;
      if (!data.has_more) return candidates;
    }
    if (attempt) throw new McpError('MCP_CATALOG_CHANGED');
    diagnostic({stage:'retry-search',query});
  }
}
export async function collectItpro({ client = createItproMcpClient(), now = Date.now(), categories = ITPRO_CATEGORIES, diagnostic = () => {} } = {}) {
  const streams = Object.fromEntries(categories.map(category => [`itpro/${category}`,{outcome:'success',complete:true,items:[],observations:[]}]));
  try {
    if (categories.some(category => !ITPRO_CATEGORIES.includes(category))) throw new McpError('MCP_CATEGORY');
    const candidates = new Map();
    for (const query of ITPRO_SEARCH_TERMS) for (const [id,candidate] of await search(client,query,now,diagnostic)) {
      if (candidates.has(id) && JSON.stringify(candidates.get(id)) !== JSON.stringify(candidate)) throw new McpError('MCP_CATALOG_CHANGED');
      candidates.set(id,candidate);
    }
    for (const [id,candidate] of candidates) {
      const data = await client.callTool('get_job_details',{job_id:id});
      if (jobId(data.id) !== id || !Number.isSafeInteger(Number(data.category_id)) || Number(data.category_id) < 1) throw new McpError('MCP_JOB_ID');
      const category = ITPRO_CATEGORY_IDS[Number(data.category_id)];
      if (!category || !categories.includes(category)) continue;
      const key = `itpro/${category}`, type = ITPRO_WORK_TYPES[Number(data.type_id)];
      if (!type || typeof data.title !== 'string' || data.company != null && typeof data.company !== 'string' || clean(data.title) !== candidate.title || clean(data.company) !== candidate.company || itproPostedAt(data.created_on) !== candidate.postedAt || type !== candidate.employmentType) throw new McpError('MCP_CATALOG_CHANGED');
      const {id:unused,...item} = candidate;
      // Deliberately ignore description, website, logos and private/application fields.
      streams[key].observations.push(item);
      if (groupsFor(item,STREAMS[key].groups).length) streams[key].items.push(item);
      diagnostic({stage:'detail',category});
    }
    diagnostic({stage:'complete',...client.stats?.(),jobs:Object.values(streams).reduce((sum,stream)=>sum+stream.items.length,0)});
    return streams;
  } catch (error) {
    const known = error instanceof McpError ? error.code : error?.code === 'SOURCE_CHALLENGE' ? 'SOURCE_CHALLENGE' : 'MCP_COLLECTION';
    diagnostic({stage:'incomplete',code:known,...client.stats?.()});
    return Object.fromEntries(categories.map(category => [`itpro/${category}`,{outcome:'partial',complete:false,items:[],...(known==='SOURCE_CHALLENGE'?{reason:'security-challenge'}:{})}]));
  }
}
