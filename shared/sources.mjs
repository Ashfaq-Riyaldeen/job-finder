import { GROUPS, SOURCE_GROUPS, categoryLevels } from './categories.mjs';
import { BOARDS, boardFor } from './boards.mjs';

export const PROVIDERS = {
  eight5: { label: 'Eight5', url: 'https://eight5.lk/jobs', active: true },
  itpro: { label: 'ITPro', url: 'https://itpro.lk/', active: true },
  topjobs: { label: 'TopJobs', url: 'https://www.topjobs.lk/', active: true },
  rooster: { label: 'Rooster', url: 'https://rooster.jobs/', active: true },
  xpressjobs: {label:'XpressJobs',url:'https://xpress.jobs/',active:false,reason:'Pending: the GitHub runner received a security challenge. Local search dates were null and detail timestamps have no verified timezone/publication meaning.'},
  ikman: {label:'ikmanJOBS',url:'https://ikman.lk/en/ads/sri-lanka/jobs',active:true},
  hotjobs: {label:'HotJobs',url:'https://hotjobs.lk/',active:true},
  jobeka: {label:'JobEka',url:'https://jobeka.lk/jobs',active:true},
  dreamjobs: {label:'DreamJobs',url:'https://dreamjobs.lk/jobs',active:true},
  governmentjobs: {label:'GovernmentJobs',url:'https://governmentjobs.lk/',active:true},
  greenhouse: {label:'Greenhouse',url:'https://boards.greenhouse.io/infuse',active:true},
  lever: {label:'Lever',url:'https://jobs.lever.co/',active:true},
  smartrecruiters: {label:'SmartRecruiters',url:'https://jobs.smartrecruiters.com/',active:true},
  workday: {label:'Workday',url:'https://www.workday.com/',active:false,reason:'Pending: the five configured employer APIs returned verification responses (HTTP 429). No challenge bypass is attempted.'},
  ashby: {label:'Ashby',url:'https://jobs.ashbyhq.com/',active:false,reason:'Pending: no employer board was supplied. No organization identifier is guessed.'},
  careers360: {label:'Careers360',url:'https://careers360.lk/',active:false,reason:'Unavailable: the supplied site shows a HotJobs coming-soon page, not an independent job feed.'},
  jobber: {label:'Jobber',url:'https://jobber.lk/',active:false,reason:'Unavailable: local requests timed out and the GitHub runner received HTTP 522; no functioning feed has been verified.'},
  jobsnet: {label:'JobsNet',url:'https://jobsnet.lk/',active:false,reason:'Unavailable: TLS certificate validation failed. Certificate verification remains enabled.'},
};
export const ITPRO_CATEGORIES = ['software-engineering', 'web-development', 'information-technology', 'devops-cloud', 'ai-and-data'];
export const STREAMS = {
  ...(PROVIDERS.rooster.active ? {'rooster/technology':{source:'rooster',category:'technology',groups:Object.keys(GROUPS),expanded:true}} : {}),
  ...Object.fromEntries(Object.entries(SOURCE_GROUPS).map(([key, group]) => [`eight5/${key}`, { source: 'eight5', category: key, groups: [group] }])),
  ...Object.fromEntries(ITPRO_CATEGORIES.map(key => [`itpro/${key}`, { source: 'itpro', category: key, groups: key === 'software-engineering' || key === 'web-development' ? ['engineering'] : key === 'ai-and-data' ? ['ai_data'] : ['devops_cloud', 'security'] }])),
  'topjobs/software': { source: 'topjobs', category: 'software', groups: Object.keys(GROUPS) },
  ...Object.fromEntries(['ikman','hotjobs','jobeka','dreamjobs','governmentjobs'].map(source=>[`${source}/technology`,{source,category:'technology',groups:Object.keys(GROUPS),expanded:true}])),
  ...Object.fromEntries(BOARDS.filter(board=>PROVIDERS[board.source].active).map(board=>[`${board.source}/${board.id}`,{source:board.source,category:board.id,label:board.label,groups:Object.keys(GROUPS),expanded:true}])),
};
export const BASE_STREAMS = Object.keys(STREAMS).filter(key=>!STREAMS[key].expanded);
export const sourceMembership = job => [...new Set((job.sourceRecords || [{source:job.source || 'eight5'}]).map(record=>record.source))];
export function groupsFor(item, groups = Object.keys(GROUPS)) {
  return groups.filter(group => categoryLevels(item.title, item.employmentType || '', group, item.seniority || '').length);
}
export function listingIdentity(value) {
  const url = new URL(value);
  if (url.protocol !== 'https:' || url.port || url.username || url.password || /%|\\|;/.test(url.pathname)) throw new Error('Unsafe listing');
  let match;
  if (url.hostname === 'eight5.lk' && (match = url.pathname.match(/^\/jobs\/([\w-]+)\/?$/))) return { source: 'eight5', id: `eight5:${match[1]}` };
  if (url.hostname === 'itpro.lk' && (match = url.pathname.match(/^\/job\/(\d+)\/(?:[a-zA-Z0-9-]+\/?)?$/))) return { source: 'itpro', id: `itpro:${Number(match[1])}` };
  if (['topjobs.lk', 'www.topjobs.lk'].includes(url.hostname) && /^\/employer\/(?:JobAdvertismentServlet|advertismentpreview\.jsp)$/.test(url.pathname) && /^\d+$/.test(url.searchParams.get('jc') || '')) return { source: 'topjobs', id: `topjobs:${Number(url.searchParams.get('jc'))}` };
  if (url.hostname === 'rooster.jobs' && (match = url.pathname.match(/^\/jobs\/(\d+)\/?$/))) return { source: 'rooster', id: `rooster:${Number(match[1])}` };
  if (['xpress.jobs','xpressjobs.lk'].includes(url.hostname) && (match=url.pathname.match(/^\/jobs\/view\/(\d+)\/[\w-]+\/?$/))) return {source:'xpressjobs',id:`xpressjobs:${match[1]}`};
  if (url.hostname==='ikman.lk'&&(match=url.pathname.match(/^\/en\/ad\/([a-z0-9-]+)\/?$/))) return {source:'ikman',id:`ikman:${match[1]}`};
  if (url.hostname==='hotjobs.lk'&&(match=url.pathname.match(/^\/jobs\/[\w-]+\/(\d+)\/?$/))) return {source:'hotjobs',id:`hotjobs:${match[1]}`};
  if (url.hostname==='jobeka.lk'&&(match=url.pathname.match(/^\/jobs\/[\w-]+-(\d+)\/?$/))) return {source:'jobeka',id:`jobeka:${match[1]}`};
  if (url.hostname==='dreamjobs.lk'&&(match=url.pathname.match(/^\/jobs\/([\w-]+)\/?$/))) return {source:'dreamjobs',id:`dreamjobs:${match[1]}`};
  if(url.hostname==='governmentjobs.lk'&&url.pathname==='/vacancy_details.php'&&/^[\w+/=-]+$/.test(url.searchParams.get('aid')||''))return{source:'governmentjobs',id:`governmentjobs:${url.searchParams.get('aid').replaceAll('+','-').replaceAll('/','_').replaceAll('=','')}`};
  if(['boards.greenhouse.io','job-boards.greenhouse.io'].includes(url.hostname)&&(match=url.pathname.match(/^\/([\w.-]+)\/jobs\/(\d+)\/?$/))&&boardFor('greenhouse',match[1]))return{source:'greenhouse',id:`greenhouse:${match[1]}:${match[2]}`};
  if(url.hostname==='jobs.lever.co'&&(match=url.pathname.match(/^\/([\w.-]+)\/([\w-]+)(?:\/apply)?\/?$/))&&boardFor('lever',match[1]))return{source:'lever',id:`lever:${match[1]}:${match[2]}`};
  if(url.hostname==='jobs.smartrecruiters.com'&&(match=url.pathname.match(/^\/([\w.-]+)\/(\d+)(?:-[\w-]+)?\/?$/))&&boardFor('smartrecruiters',match[1]))return{source:'smartrecruiters',id:`smartrecruiters:${match[1]}:${match[2]}`};
  const wd=BOARDS.find(board=>board.source==='workday'&&url.hostname===`${board.id}.${board.cluster}.myworkdayjobs.com`);
  if(wd&&url.pathname.startsWith(`/${wd.site}/job/`)&&(match=url.pathname.match(/_([\w-]+)\/?$/)))return{source:'workday',id:`workday:${wd.id}:${match[1]}`};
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
  } else if(identity.source==='governmentjobs'){const aid=url.searchParams.get('aid');url.search='';url.searchParams.set('aid',aid);}
  else url.search = '';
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
