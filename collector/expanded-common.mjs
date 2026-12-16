import { load } from 'cheerio';
import { setTimeout as delay } from 'node:timers/promises';
import { setDefaultResultOrder } from 'node:dns';
import { BOARDS } from '../shared/boards.mjs';
import { groupsFor, listingIdentity, cleanListing } from '../shared/sources.mjs';
import { postingDate, isRecentPosting } from '../shared/eligibility.mjs';
import { safeUrl } from '../shared/feed.mjs';
setDefaultResultOrder('ipv4first');
export const TERMS=['engineer','developer','analyst','scientist','consultant','specialist','administrator','sre'];
export const clean=value=>String(value??'').replace(/\s+/g,' ').trim();
export class CollectionError extends Error {constructor(code){super('Source collection incomplete');this.code=code;}}
export const check=(value,code='structure')=>{if(!value)throw new CollectionError(code);};
export const success=items=>({outcome:'success',complete:true,items});
export const incomplete=error=>({outcome:'partial',complete:false,items:[],reason:['publication-date','pagination','security-challenge','rate-limit'].includes(error?.code)?error.code:'access'});
export function localLocation(value,country='') {
 const text=clean(value),code=clean(country);
 if(code&&!/^(?:lk|lka|sri lanka)$/i.test(code))return false;
 if(/\b(?:india|singapore|dubai|australia|canada|united states|united kingdom|london|sydney|melbourne|new york|hyderabad|bangalore|us only|eu only|overseas)\b/i.test(text))return false;
 if(code)return true;
 return /\b(?:sri lanka|colombo|gampaha|kalutara|kandy|galle|matara|jaffna|kurunegala|negombo|malabe|battaramulla|nugegoda|maharagama|moratuwa|panadura|rajagiriya|dehiwala|wattala|katunayake|kotte|ratnapura|badulla|anuradhapura|trincomalee|batticaloa|nawala|kadawatha|mount lavinia|pannipitiya|thalawathugoda)\b/i.test(text);
}
export function sourceDate(value) {
 if(typeof value==='number'&&Number.isFinite(value))value=new Date(value).toISOString();
 if(typeof value!=='string'||!postingDate(value))throw new CollectionError('publication-date');
 if(value.length===10)return{postedOn:value};
 return{postedAt:value};
}
export function candidate(item,now=Date.now()) {
 if(!groupsFor(item).length||item.sriLankaEligible!==true)return false;
 const date=item.postedAt||item.postedOn;check(date,'publication-date');
 if(item.closesOn&&item.closesOn<postingDate(new Date(now).toISOString()))return false;
 return isRecentPosting(date,now);
}
const hostTails=new Map();
const htmlHosts=['ikman.lk','hotjobs.lk','jobeka.lk','dreamjobs.lk','governmentjobs.lk','xpress.jobs','api.rooster.jobs'];
export function approvedTarget(input){
 const url=new URL(input);check(url.protocol==='https:'&&!url.port&&!url.hash&&!url.username&&!url.password&&!/%|\\|;/.test(url.pathname),'target');
 // Rooster must use its isolated, DNS-pinned client, never this legacy transport.
 check(!['api.rooster.jobs','xpress.jobs','www.jobnest.lk','jobnest.lk','wd5.myworkdaysite.com'].includes(url.hostname)&&!url.hostname.endsWith('.myworkdayjobs.com'),'target');
 const h=url.hostname,p=url.pathname;
 const api=(h==='boards-api.greenhouse.io'&&/^\/v1\/boards\/infuse\/jobs(?:\/\d+)?$/.test(p))||(h==='api.lever.co'&&BOARDS.some(b=>b.source==='lever'&&p===`/v0/postings/${b.id}`))||(h==='api.smartrecruiters.com'&&BOARDS.some(b=>b.source==='smartrecruiters'&&p.startsWith(`/v1/companies/${b.id}/postings`)))||BOARDS.some(b=>b.source==='workday'&&h===`${b.id}.${b.cluster}.myworkdayjobs.com`&&p.startsWith(`/wday/cxs/${b.id}/${b.site}/`));
 const html=htmlHosts.includes(h)&&(
 h==='ikman.lk'&&/^\/en\/(?:ads\/sri-lanka\/[\w-]+|ad\/[\w-]+)\/?$/.test(p)||
 h==='hotjobs.lk'&&/^\/(?:sitemap\/jobs.xml|jobs\/[\w-]+\/\d+)\/?$/.test(p)||
 h==='jobeka.lk'&&/^\/jobs(?:\/[\w-]+-\d+)?\/?$/.test(p)||
 h==='dreamjobs.lk'&&/^\/(?:jobs(?:\/[\w-]+)?|industry\/[\w-]+)\/?$/.test(p)||
 h==='governmentjobs.lk'&&/^\/(?:index.php|vacancy_details.php)$/.test(p)||
 h==='xpress.jobs'&&/^\/(?:sitemap.xml|api\/jobs\/(?:searchJobs|publishedJob))$/.test(p)||
 h==='api.rooster.jobs'&&p==='/jobSearch/jobs/search');
 check(api||html,'target');
 const allowed=['page','keyword','query','ipp','aid','mode','skip','limit','offset','country','content','pageSize','locations','sectors','jobTypes','careerLevels','sortBy','byCVLess','byWalkIn','jobId'];
 check([...url.searchParams.keys()].every(key=>allowed.includes(key)),'target');return url;
}
export function createExpandedTransport({fetchImpl=fetch,wait=delay,clock=Date.now,deadline=Date.now()+55*60000,maxRequests=650}={}){
 let count=0;const started=clock();
 const request=async(input,options={})=>{
  const url=approvedTarget(input),api=/^(?:api\.|boards-api\.)/.test(url.hostname)||url.pathname.startsWith('/wday/')||url.pathname.startsWith('/api/');
  check(!options.headers || Object.keys(options.headers).length===0,'target');
  const prior=hostTails.get(url.host)||Promise.resolve();
  const run=prior.then(async()=>{
   for(let attempt=0;attempt<3;attempt++){
    check(++count<=maxRequests&&clock()<deadline&&clock()-started<25*60000,'budget');
    await wait(api?500:1500);let response;
    try{response=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.timeout(20000),headers:{'User-Agent':'LankaEngineeringJobs/1.0 (+https://github.com/Ashfaq-Riyaldeen/job-finder)',Accept:'application/json,text/html,application/xml',...(options.body?{'Content-Type':'application/json'}:{}),...options.headers},method:options.body?'POST':'GET',...(options.body?{body:JSON.stringify(options.body)}:{})});}
    catch{if(attempt===2)throw new CollectionError('network');continue;}
    if(!response.ok){await response.body?.cancel();if([403,429].includes(response.status)&&(/challenge/i.test(response.headers.get('cf-mitigated')||'')||response.status===403||/text\/html/i.test(response.headers.get('content-type')||'')))throw new CollectionError('security-challenge');if(![429,500,502,503,504].includes(response.status)||attempt===2)throw new CollectionError(`http-${response.status}`);const retry=response.headers.get('retry-after');const ms=retry?(/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-clock()):2000*(attempt+1);check(Number.isFinite(ms)&&ms<=60000&&clock()+Math.max(ms,0)<deadline,'budget');await wait(Math.max(ms,0));continue;}
    const reader=response.body?.getReader();check(reader);let bytes=0;const chunks=[];
    try{while(true){const{value,done}=await reader.read();if(done)break;bytes+=value.length;check(bytes<=8*1024*1024,'response-size');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
    const text=new TextDecoder().decode(Buffer.concat(chunks));
    if(/(?:cf-chl-|verify you are human|captcha-container)/i.test(text.slice(0,12000)))throw new CollectionError('security-challenge');
    return text;
   }
  });hostTails.set(url.host,run.catch(()=>{}));return run;
 };
 request.json=async(url,options)=>{try{return JSON.parse(await request(url,options));}catch(error){if(error instanceof CollectionError)throw error;throw new CollectionError('json');}};
 request.stats=()=>({requests:count,elapsedMs:clock()-started});
 return request;
}
export function embeddedJson(text,marker){
 const at=text.indexOf(marker);check(at>=0);const start=text.indexOf('{',at+marker.length);check(start>=0);let depth=0,quoted=false,escape=false;
 for(let i=start;i<text.length;i++){const c=text[i];if(quoted){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')quoted=false;}else if(c==='"')quoted=true;else if(c==='{')depth++;else if(c==='}'&&!--depth){try{return JSON.parse(text.slice(start,i+1));}catch{break;}}}
 throw new CollectionError('embedded-json');
}
export function jsonLdJob(html,listingUrl){
 const $=load(html),rows=[];function visit(v){if(Array.isArray(v))return v.forEach(visit);if(!v||typeof v!=='object')return;if([].concat(v['@type']).includes('JobPosting'))rows.push(v);if(v['@graph'])visit(v['@graph']);}
 $('script[type="application/ld+json"]').each((_,e)=>{try{visit(JSON.parse($(e).text()));}catch{throw new CollectionError('jsonld');}});
 const unique=[...new Map(rows.map(row=>[JSON.stringify(row),row])).values()];check(unique.length===1);const data=unique[0];
 if(data.url){check(listingIdentity(data.url).id===listingIdentity(listingUrl).id);}
 const locs=[].concat(data.jobLocation||[]);const addresses=locs.map(v=>v.address||{}),countries=addresses.map(v=>typeof v.addressCountry==='object'?v.addressCountry.name:v.addressCountry);
 const location=addresses.map(v=>clean([v.addressLocality,v.addressRegion].filter(Boolean).join(', '))).filter(Boolean).join(' / ');
 const remote=data.jobLocationType==='TELECOMMUTE';const permitted=[].concat(data.applicantLocationRequirements||[]).some(v=>localLocation(v.name||v.addressCountry||''));
 const result={title:clean(data.title),company:clean(data.hiringOrganization?.name),listingUrl:cleanListing(listingUrl),location:location||(remote?'Remote':''),employmentType:[].concat(data.employmentType||[]).map(v=>clean(v).toLowerCase().replaceAll('_','-')).join(' / '),sriLankaEligible:remote?permitted:addresses.some((v,i)=>localLocation([v.addressLocality,v.addressRegion].join(' '),countries[i])),...sourceDate(data.datePosted)};
 check(result.title);if(data.validThrough&&postingDate(data.validThrough))result.closesOn=postingDate(data.validThrough);
 const apply=$('a[href]').filter((_,e)=>/^Apply\b/i.test(clean($(e).text()))).map((_,e)=>new URL($(e).attr('href'),listingUrl).href).get().find(v=>safeUrl(v)&&!v.startsWith(listingUrl+'#'));
 if(apply)result.applyUrl=apply;return result;
}
