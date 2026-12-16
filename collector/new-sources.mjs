import { load } from 'cheerio';
import { createPublicTransport, check, parsePublicJson } from './public-transport.mjs';
import { BOARDS } from '../shared/boards.mjs';
import { groupsFor, cleanListing } from '../shared/sources.mjs';
import { sourceDate, candidate, localLocation } from './expanded-common.mjs';
import { postingDate, isRecentPosting } from '../shared/eligibility.mjs';

const clean=(v,max=500)=>{check(v==null||typeof v==='string');const s=(v||'').replace(/\s+/g,' ').trim();check(s.length<=max,'field-size');return s;};
const int=(v,min,max)=>/^\d+$/.test(String(v))&&Number.isSafeInteger(Number(v))&&Number(v)>=min&&Number(v)<=max;
export function workdayPath(value){check(typeof value==='string'&&value.length<500&&/^\/job\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(value),'target');return value;}
export function sourceRequest(source,input,options={}){
 check(Object.keys(options).every(k=>k==='body'),'headers');
 const u=new URL(input);check(u.protocol==='https:'&&!u.port&&!u.hash&&!u.username&&!u.password&&!/%|\\|;/.test(u.pathname),'target');
 const spec={url:u.href,method:'GET',type:'json'};
 const keys=[...u.searchParams.keys()];check(new Set(keys).size===keys.length,'target');
 if(source==='xpressjobs'){
  check(u.origin==='https://xpress.jobs'&&!options.body,'target');
  if(u.pathname==='/api/jobs/allSectors')check(!u.search,'target');
  else if(u.pathname==='/api/jobs/publishedJob')check(keys.join(',')==='jobId'&&int(u.searchParams.get('jobId'),1,Number.MAX_SAFE_INTEGER),'target');
  else{
   const expected={pageSize:'100',keyword:'',locations:'',sectors:'30',jobTypes:'',careerLevels:'',sortBy:'SortedCreateDate DESC',byCVLess:'false',byWalkIn:'false'};
   check(u.pathname==='/api/jobs/searchJobs'&&keys.length===11&&keys.every(k=>['page','postedIn',...Object.keys(expected)].includes(k)),'target');
   check(int(u.searchParams.get('page'),1,5)&&['1','7'].includes(u.searchParams.get('postedIn'))&&Object.entries(expected).every(([k,v])=>u.searchParams.get(k)===v),'target');
  }
 }else if(source==='jobnest'){
  check(u.origin==='https://www.jobnest.lk','target');spec.type='html';
  if(u.pathname==='/vacancy.php')check(!options.body&&keys.join(',')==='vacancy_id'&&int(u.searchParams.get('vacancy_id'),1,Number.MAX_SAFE_INTEGER),'target');
  else{
   const b=options.body;check(u.pathname==='/curd/curd_filter_category.php'&&!u.search&&b&&Object.keys(b).sort().join(',')==='category,district,employment_type,limit,offset,salary','target');
   check(['it-software','it-networking'].includes(b.category)&&b.district==='all'&&b.salary==='all'&&b.employment_type==='all'&&b.limit===20&&int(b.offset,0,380)&&b.offset%20===0,'body');
   Object.assign(spec,{method:'POST',payload:new URLSearchParams(b).toString(),contentType:'application/x-www-form-urlencoded'});
  }
 }else{
  const board=BOARDS.find(b=>b.source==='workday'&&`workday/${b.id}`===source);check(board,'target');
  if(input===board.api+'/jobs'){
   const b=options.body;check(!u.search&&b&&Object.keys(b).sort().join(',')==='appliedFacets,limit,offset,searchText','body');
   check(b.limit===20&&int(b.offset,0,80)&&b.offset%20===0&&b.searchText===''&&JSON.stringify(b.appliedFacets)===JSON.stringify({[board.facet]:[board.facetId]}),'body');
   Object.assign(spec,{method:'POST',payload:JSON.stringify(b),contentType:'application/json'});
  }else{check(!options.body&&!u.search&&input.startsWith(board.api+'/job/'),'target');workdayPath(input.slice(board.api.length));}
 }
 return spec;
}
export const createNewTransport=(source,options={})=>createPublicTransport({...options,maxRequests:source==='jobnest'?40:source==='xpressjobs'?26:25,buildRequest:(u,o)=>sourceRequest(source,u,o)});
const success=items=>({outcome:'success',complete:true,items});
function inertHtml(html){
 const $=load(html),stack=[[$.root()[0],0]];let nodes=0;
 while(stack.length){const [node,depth]=stack.pop();check(depth<=100&&++nodes<=100000,'depth');for(const child of node.children||[])stack.push([child,depth+1]);}
 return $;
}
export function xpressDate(value){check(typeof value==='string','publication-date');const date=/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?$/.test(value)?value+'+05:30':value;return sourceDate(date);}
export async function collectXpress({request=createNewTransport('xpressjobs'),now=Date.now()}={}){
 const sectors=await request.json('https://xpress.jobs/api/jobs/allSectors');check(Array.isArray(sectors)&&sectors.some(s=>s.sectorId===30&&s.friendlyName==='it'));
 const items=[],ids=new Set();let total,details=0;
 for(let page=1;page<=5;page++){
  const url=new URL('https://xpress.jobs/api/jobs/searchJobs');url.search=new URLSearchParams({page,pageSize:100,keyword:'',locations:'',sectors:30,jobTypes:'',careerLevels:'',postedIn:7,sortBy:'SortedCreateDate DESC',byCVLess:false,byWalkIn:false}).toString();
  const rows=await request.json(url.href);check(Array.isArray(rows)&&rows.length<=100);
  if(!rows.length){check(!ids.size||ids.size===total,'pagination');return success(items);}
  total??=rows[0].recordCount;check(Number.isSafeInteger(total)&&total>=rows.length,'pagination');
  for(const row of rows){check(Number.isSafeInteger(row.jobId)&&row.jobId>0&&!ids.has(row.jobId),'pagination');check(row.recordCount===total,'pagination');ids.add(row.jobId);
   if(!groupsFor({title:row.jobTitle,employmentType:row.jobType}).length||!localLocation(row.locations))continue;
   check(++details<=20,'budget');const d=await request.json(`https://xpress.jobs/api/jobs/publishedJob?jobId=${row.jobId}`);check(d.jobId===row.jobId&&d.jobTitle===row.jobTitle&&d.jobItem?.jobId===row.jobId);
   if(d.jobItem.archived===true)continue;
   const slug=clean(d.jobTitle,300).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');check(slug);
   const item={title:clean(d.jobTitle,300),company:clean(d.organization?.organizationName||d.jobItem.organizationName,300),location:clean(d.jobItem.locations),employmentType:clean(d.jobItem.jobType),listingUrl:`https://xpress.jobs/jobs/view/${row.jobId}/${slug}`,sriLankaEligible:localLocation(d.jobItem.locations),...xpressDate(d.createdDate)};
   if(d.jobItem.expiryDateOnWebsite){const expiry=d.jobItem.expiryDateOnWebsite.slice(0,10);check(postingDate(expiry));item.closesOn=expiry;}
   if(candidate(item,now))items.push(item);
  }
  if(ids.size===total)return success(items);check(rows.length===100&&ids.size<total,'pagination');
 }check(false,'pagination');
}
export function jobnestDate(text){const m=text.match(/Posted:\s*(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{4})/i);check(m,'publication-date');const month=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'].indexOf(m[2].toLowerCase())+1;return sourceDate(`${m[3]}-${String(month).padStart(2,'0')}-${m[1].padStart(2,'0')}`);}
export function jobnestCards(html){const $=inertHtml(html);$('script,style,form,iframe,noscript').remove();const cards=$('article.job-card');if(!cards.length){check($.text().replace(/\s+/g,' ').trim()==='No vacancies found.');return [];}
 return cards.map((_,e)=>{const c=$(e),m=(c.attr('onclick')||'').match(/^viewVacancy\(event,\s*(\d+)\);?$/);check(m&&int(m[1],1,Number.MAX_SAFE_INTEGER));return{id:Number(m[1]),title:clean(c.find('.job-title').text(),300),...jobnestDate(c.text())};}).get();}
export async function collectJobnest({request=createNewTransport('jobnest'),now=Date.now()}={}){
 const rows=new Map();let pages=0,details=0;
 for(const category of ['it-software','it-networking']){const seen=new Set();let complete=false;
  for(let offset=0;pages<20;offset+=20){pages++;const cards=jobnestCards(await request('https://www.jobnest.lk/curd/curd_filter_category.php',{body:{category,district:'all',salary:'all',employment_type:'all',offset,limit:20}}));check(cards.length<=20);
   for(const row of cards){check(!seen.has(row.id),'pagination');seen.add(row.id);if(rows.has(row.id))check(JSON.stringify(rows.get(row.id))===JSON.stringify(row));rows.set(row.id,row);}
   if(cards.length<20){complete=true;break;}
  }check(complete,'pagination');
 }
 const items=[];
 for(const row of rows.values()){
  if(!groupsFor(row).length||!isRecentPosting(row.postedOn,now))continue;check(++details<=20,'budget');
  const listingUrl=`https://www.jobnest.lk/vacancy.php?vacancy_id=${row.id}`,$=inertHtml(await request(listingUrl));$('script,style,form').remove();
  const title=clean($('h1,h2,h3,h4,h5').first().text(),300),text=$.text().replace(/\s+/g,' ');check(title===row.title&&new RegExp(`Job Ref No:\\s*${row.id}\\b`).test(text));
  const m=text.match(/([^|]+)\|\s*(Full Time|Part Time|Contract|Internship|Temporary)\s+([^|]+)\|/i);check(m);
  const item={title,company:clean(m[1].trim().split(title).pop(),300),employmentType:m[2],location:clean(m[3]),listingUrl,sriLankaEligible:localLocation(m[3]),postedOn:row.postedOn};
  const expiry=text.match(/Closing Date\s*:\s*(\d{4}-\d\d-\d\d)/);if(expiry){check(postingDate(expiry[1]));item.closesOn=expiry[1];}
  if(candidate(item,now))items.push(item);
 }return success(items);
}
export async function collectWorkday(board,{request=createNewTransport(`workday/${board.id}`),now=Date.now()}={}){
 const items=[],ids=new Set();let total,details=0;
 for(let offset=0;offset<100;offset+=20){const d=await request.json(board.api+'/jobs',{body:{appliedFacets:{[board.facet]:[board.facetId]},limit:20,offset,searchText:''}});check(Array.isArray(d.jobPostings)&&Number.isSafeInteger(d.total));total??=d.total;
  for(const row of d.jobPostings){const path=workdayPath(row.externalPath);check(!ids.has(path),'pagination');ids.add(path);if(!groupsFor({title:row.title}).length)continue;check(++details<=20,'budget');const detail=await request.json(board.api+path),j=detail.jobPostingInfo;check(j&&j.title===row.title&&/^[\w-]{1,100}$/.test(j.jobReqId));check(path.endsWith('_'+j.jobReqId));
   const item={title:clean(j.title,300),company:board.label,location:clean(j.location),employmentType:clean(j.timeType),listingUrl:cleanListing(board.publicBase+path),sriLankaEligible:localLocation(j.location,j.country?.descriptor),...sourceDate(j.startDate)};if(candidate(item,now))items.push(item);
  }if(ids.size===total)return success(items);check(d.jobPostings.length===20&&ids.size<total,'pagination');
 }check(false,'pagination');
}
