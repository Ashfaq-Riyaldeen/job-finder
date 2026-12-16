import { load } from 'cheerio';
import { groupsFor, cleanListing, listingIdentity } from '../shared/sources.mjs';
import { postingDate } from '../shared/eligibility.mjs';
import { clean,check,sourceDate,localLocation,candidate,success,embeddedJson,jsonLdJob,TERMS,createExpandedTransport } from './expanded-common.mjs';

export function parseIkmanListing(text){
 const data=embeddedJson(text,'window.initialData').serp?.ads?.data;check(data&&Array.isArray(data.ads)&&Array.isArray(data.topAds));
 const paging=data.paginationData;check(paging&&Number.isInteger(paging.total)&&Number.isInteger(paging.pageSize)&&paging.pageSize>0&&Number.isInteger(paging.activePage),'pagination');
 const rows=[...new Map([...data.ads,...data.topAds].map(row=>{check(row.slug&&row.title);return[row.slug,row];})).values()];return{rows,paging};
}
export function parseIkmanDetail(text,url){
 const ad=embeddedJson(text,'window.initialData').adDetail?.data?.ad;check(ad&&`https://ikman.lk/en/ad/${ad.slug}`===url);const props=Object.fromEntries((ad.properties||[]).map(p=>[p.key,p.value]));
 const location=typeof ad.location==='string'?ad.location:ad.location?.name;
 const country=/^LK(?:-|$)/.test(ad.location?.geo_region||'')?'LK':'';
 const item={title:clean(ad.title),company:clean(props.company_name),listingUrl:cleanListing(url),location:clean(location),employmentType:clean(props.employment),sriLankaEligible:ad.isLocalJob===true&&localLocation(location,country),...sourceDate(ad.adDate)};
 const portal=ad.job?.apply_via?.external_url;if(typeof portal==='string'&&/^https?:\/\//.test(portal))item.applyUrl=portal;
 return{item,open:ad.status==='active'||ad.status==='published'};
}
export async function collectIkman({request=createExpandedTransport(),now=Date.now()}={}){
 const urls=new Set(),items=[];
 for(const term of TERMS){let expected;
  for(let page=1;page<=40;page++){
   const {rows,paging}=parseIkmanListing(await request(`https://ikman.lk/en/ads/sri-lanka/jobs?query=${term}&page=${page}`));
   check(paging.activePage===page,'pagination');expected??=paging.total;check(paging.total===expected,'pagination');
   for(const row of rows)if(groupsFor({title:row.title}).length)urls.add(`https://ikman.lk/en/ad/${row.slug}`);
   if(page*paging.pageSize>=expected)break;check(rows.length&&page<40,'pagination');
  }
 }
 for(const url of urls){const {item,open}=parseIkmanDetail(await request(url),url);if(open&&candidate(item,now))items.push(item);}
 return success(items);
}
export function parseJobekaListing(html,base){
 const $=load(html),rows=[];check(/JobEka/i.test($('title').text()));
 $('.job-list-item').each((_,e)=>{const card=$(e),link=card.find('a[href*="/jobs/"]').first(),title=clean(link.find('h2,h6').first().text());check(title&&link.attr('href'));
  const url=cleanListing(new URL(link.attr('href'),base).href),text=clean(card.text());
  const closing=text.match(/\b(\d{4}-\d\d-\d\d)\b/);
  rows.push({title,listingUrl:url,expired:/\bexpired\b/i.test(text),...(closing?{closesOn:closing[1]}:{})});
 });
 const next=$('a[rel="next"]').attr('href')||$('a[aria-label="Next »"],a[aria-label="Next"]').attr('href');
 if(!rows.length)check(/no jobs|no results|not found|could not find/i.test($('body').text()));
 return{rows,next:next?new URL(next,base).href:null};
}
export async function collectJobeka({request=createExpandedTransport(),now=Date.now()}={}){
 const found=new Map(),today=postingDate(new Date(now).toISOString());
 for(const term of TERMS){let url=`https://jobeka.lk/jobs?keyword=${term}`;const pages=new Set(),seen=new Set();
  for(let page=0;url;page++){
   check(page<300&&!pages.has(url),'pagination');pages.add(url);const result=parseJobekaListing(await request(url),url);
   const fresh=result.rows.filter(row=>!seen.has(row.listingUrl));check(!result.rows.length||fresh.length,'pagination');result.rows.forEach(row=>seen.add(row.listingUrl));
   for(const row of result.rows)if(groupsFor(row).length&&!row.expired&&(!row.closesOn||row.closesOn>=today))found.set(listingIdentity(row.listingUrl).id,row);
   url=result.next;
  }
 }
 const items=[];for(const row of found.values()){
  const html=await request(row.listingUrl);if(/This job is expired/i.test(html))continue;
  const item=jsonLdJob(html,row.listingUrl);check(item.title===row.title);if(candidate(item,now))items.push(item);
 }return success(items);
}
export function parseHotjobsSitemap(xml){
 const $=load(xml,{xml:true});check($('urlset').length===1);const links=$('url loc').map((_,e)=>$(e).text().trim()).get();check(links.length);
 return [...new Set(links.map(url=>cleanListing(url)))];
}
export function parseHotjobsDetail(html,url){
 const $=load(html),records=[];function walk(v){if(!v||typeof v!=='object')return;if(v.jobPostId!=null&&v.jobTitle)records.push(v);Object.values(v).forEach(walk);}
 $('script').each((_,e)=>{
  const script=$(e).text(),prefix='self.__next_f.push(';if(!script.startsWith(prefix))return;
  let chunk;try{chunk=JSON.parse(script.slice(prefix.length).replace(/;?\s*$/,'').replace(/\)$/,''));}catch{return;}
  if(chunk[0]!==1||typeof chunk[1]!=='string')return;
  for(const line of chunk[1].split('\n')){const colon=line.indexOf(':');if(colon<0)continue;try{walk(JSON.parse(line.slice(colon+1)));}catch{/* Flight references and text chunks are not job objects. */}}
 });
 const id=listingIdentity(url).id.split(':')[1],matches=records.filter(r=>String(r.jobPostId)===id);check(matches.length>0);
 const job=matches[0],item=jsonLdJob(html,url);check(clean(job.jobTitle)===item.title);
 const meta=job.enumData;check(meta&&Array.isArray(meta.country)&&meta.country.length===1&&Array.isArray(meta.location));
 item.location=meta.location.map(clean).join(' / ');item.sriLankaEligible=job.isForeignJob!==true&&meta.country.every(country=>localLocation(item.location,country));
 item.employmentType=[...meta.jobType||[],...meta.employmentType||[]].map(clean).join(' / ');
 if(meta.experienceLevel)item.seniority=[].concat(meta.experienceLevel).map(clean).join(' / ');
 if(job.receiveApplications==='external'&&/^https?:\/\//.test(job.receiveApplicationsUrl||''))item.applyUrl=job.receiveApplicationsUrl;
 return{item,open:job.status==='Active'};
}
export async function collectHotjobs({request=createExpandedTransport(),now=Date.now()}={}){
 const urls=parseHotjobsSitemap(await request('https://hotjobs.lk/sitemap/jobs.xml'));
 const items=[];for(const url of urls){const slug=new URL(url).pathname.split('/')[2];if(!groupsFor({title:slug.replaceAll('-',' ')}).length)continue;
  const {item,open}=parseHotjobsDetail(await request(url),url);
  if(open&&candidate(item,now))items.push(item);
 }return success(items);
}
export function parseGovernmentJobs(html){
 const $=load(html),cards=$('.grid-view.product');check(cards.length&&/Government Job Vacancies/i.test($('title').text()));
 return cards.map((_,e)=>{
  const card=$(e),link=card.find('a[href*="vacancy_details.php?aid="]').first();check(link.length);const title=clean(link.text()),text=clean(card.text());
  const published=text.match(/Published Date:\s*(\d{4}-\d\d-\d\d)/i),closing=text.match(/Closing Date:\s*(\d{4}-\d\d-\d\d)/i);
  const item={title,company:clean(title.split(' - ').slice(1).join(' - ')),listingUrl:cleanListing(new URL(link.attr('href'),'https://governmentjobs.lk/').href),location:'Sri Lanka',sriLankaEligible:! /\b(?:foreign|overseas)\b/i.test(text),...(published?sourceDate(published[1]):{})};
  if(closing&&postingDate(closing[1]))item.closesOn=closing[1];return item;
 }).get();
}
export async function collectGovernmentJobs({request=createExpandedTransport(),now=Date.now()}={}){
 const rows=parseGovernmentJobs(await request('https://governmentjobs.lk/index.php?page=1&ipp=All&'));
 check(new Set(rows.map(r=>r.listingUrl)).size===rows.length,'pagination');return success(rows.filter(item=>candidate(item,now)));
}
export function parseDreamjobsListing(html,base){
 const $=load(html);check(/Jobs/i.test($('title').text()));
 const jobs=new Set(),industries=new Set();$('a[href]').each((_,e)=>{const u=new URL($(e).attr('href'),base);if(u.origin!=='https://dreamjobs.lk')return;if(/^\/jobs\/[\w-]+\/?$/.test(u.pathname))jobs.add(cleanListing(u.href));if(/^\/industry\/[\w-]+\/?$/.test(u.pathname))industries.add(u.href);});
 const empty=/Currently There are No Jobs in this Section/i.test($('body').text());return{jobs:[...jobs],industries:[...industries],empty};
}
export async function collectDreamjobs({request=createExpandedTransport(),now=Date.now()}={}){
 const base='https://dreamjobs.lk/jobs',first=parseDreamjobsListing(await request(base),base),urls=new Set(first.jobs);
 for(const url of first.industries){const page=parseDreamjobsListing(await request(url),url);check(page.jobs.length||page.empty);for(const job of page.jobs)urls.add(job);}
 check(first.industries.length||first.jobs.length||first.empty);const items=[];
 for(const url of urls){const text=await request(url),item=jsonLdJob(text,url);if(candidate(item,now))items.push(item);}return success(items);
}
