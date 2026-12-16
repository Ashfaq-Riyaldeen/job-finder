import { groupsFor } from '../shared/sources.mjs';
import { candidate, localLocation, sourceDate } from './expanded-common.mjs';
import { ROOSTER_SEARCH, createRoosterTransport, requireRooster, RoosterError } from './rooster-transport.mjs';

// Four owner-supplied "Posted on" card dates match updated_at (2026-12-16/15),
// while created_at is 2026-12-07/08. Use the source's displayed listing date,
// not original creation. UTC+05:30 is owner-confirmed, not provider-documented.
export const ROOSTER_PUBLICATION = Object.freeze({field:'updated_at',meaning:'source-display-date',offset:'+05:30',basis:'matched-source-display',
  evidence:'https://rooster.jobs/?query=&limit=20&page=1&filters.country=Sri%20Lanka'});
const body = (page,limit=50) => ({query:[],limit,page,filters:{country:'Sri Lanka'}});
function text(value, max, required=false) {
  requireRooster((value == null && !required) || typeof value === 'string');
  const result = (value || '').replace(/\s+/g,' ').trim();
  requireRooster(result.length <= max && (!required || result.length > 0), 'field-size'); return result;
}
export function roosterPage(data, limit=50) {
  requireRooster(data && Array.isArray(data.body?.data) && Number.isSafeInteger(data.body.count) && data.body.count >= 0);
  requireRooster(data.body.data.length <= limit && data.body.data.length <= data.body.count, 'pagination');
  return {rows:data.body.data,count:data.body.count};
}
export function roosterDate(row, definition) {
  requireRooster(((definition?.meaning === 'publication' && definition.field === 'created_at') ||
    (definition?.meaning === 'source-display-date' && definition.field === 'updated_at')) &&
    /^https:\/\//.test(definition.evidence || ''), 'publication-date');
  let value = row[definition.field];
  requireRooster(typeof value === 'string', 'publication-date');
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(value)) {
    requireRooster(/^(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(definition.offset || ''), 'publication-date');
    value = value.replace(' ','T') + definition.offset;
  }
  requireRooster(/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-3]):[0-5]\d|[+-]14:00)$/.test(value), 'publication-date');
  return sourceDate(value);
}
export async function collectRooster({request,now=Date.now(),publication=ROOSTER_PUBLICATION}={}) {
  if (!publication) return {outcome:'pending',complete:false,items:[],reason:'publication-date'};
  request ??= createRoosterTransport();
  const items=[], ids=new Set(); let total;
  for (let page=1;page<=25;page++) {
    const {rows,count} = roosterPage(await request.json(ROOSTER_SEARCH,{body:body(page)}));
    total ??= count; requireRooster(count === total, 'pagination');
    for (const row of rows) {
      requireRooster(row && Number.isSafeInteger(row.id) && row.id > 0);
      requireRooster(!ids.has(row.id), 'pagination'); ids.add(row.id);
      const title=text(row.title,300,true), employmentType=text(row.job_type,100);
      const location=text(row.location,500,true);
      if (!groupsFor({title,employmentType}).length || !localLocation(location)) continue;
      const item = {title,company:text(row.subsidiary_company_name || row.company_name,300),location,employmentType,
        listingUrl:`https://rooster.jobs/jobs/${row.id}`,sriLankaEligible:true,...roosterDate(row,publication)};
      if (candidate(item,now)) items.push(item);
    }
    requireRooster(ids.size <= total, 'pagination');
    if (ids.size === total) return {outcome:'success',complete:true,items};
    requireRooster(rows.length === 50, 'pagination');
  }
  throw new RoosterError('pagination');
}
export async function probeRooster({request=createRoosterTransport()}={}) {
  try {
    const {rows,count} = roosterPage(await request.json(ROOSTER_SEARCH,{body:body(1,5)}),5);
    return {source:'rooster',reachable:true,count,sampled:rows.length,
      publicationDateConfigured:Boolean(ROOSTER_PUBLICATION),publicationDateBasis:ROOSTER_PUBLICATION?.basis,
      publicationOffset:ROOSTER_PUBLICATION?.offset,
      listingDateField:ROOSTER_PUBLICATION?.field,
      timestampIncludesOffset:rows.length > 0 && rows.every(row => typeof row[ROOSTER_PUBLICATION?.field] === 'string' && /T.*(?:Z|[+-]\d\d:\d\d)$/.test(row[ROOSTER_PUBLICATION.field])),
      mode:'connectivity'};
  } catch(error) { return {source:'rooster',reachable:false,code:error instanceof RoosterError ? error.code : 'structure',...(error.nextAllowedAt?{nextAllowedAt:error.nextAllowedAt}:{})}; }
}
