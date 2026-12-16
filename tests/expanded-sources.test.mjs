import { it,expect } from 'vitest';
import { BOARDS,boardFor } from '../shared/boards.mjs';
import { PROVIDERS,STREAMS,BASE_STREAMS,listingIdentity,cleanListing,sourceMembership } from '../shared/sources.mjs';
import { emptyFeed,validateStatus } from '../shared/feed.mjs';
import { reconcileSources } from '../collector/multi-pipeline.mjs';
import { collectAts } from '../collector/ats.mjs';
import { collectExpanded,runPool } from '../collector/expanded-sources.mjs';
import { sourceDate,localLocation,embeddedJson,jsonLdJob,createExpandedTransport,approvedTarget,candidate } from '../collector/expanded-common.mjs';
import { parseHotjobsDetail,parseIkmanListing,parseIkmanDetail,parseJobekaListing,parseGovernmentJobs,collectDreamjobs,collectJobeka } from '../collector/job-boards.mjs';

const stamp='2026-12-11T10:00:00Z',now=Date.parse(stamp),date='2026-12-10T12:00:00+05:30';
const data=(extra={})=>({'@type':'JobPosting',title:'Software Engineer',hiringOrganization:{name:'Synthetic'},datePosted:date,employmentType:'FULL_TIME',jobLocation:{address:{addressLocality:'Colombo',addressCountry:'LK'}},...extra});
const ld=value=>`<script type="application/ld+json">${JSON.stringify(value)}</script>`;
const all=()=>Object.fromEntries(Object.keys(STREAMS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));
it('registers retained sources and only the requested Workday accounts',()=>{
 expect(Object.keys(PROVIDERS)).toHaveLength(15);expect(BOARDS).toHaveLength(11);expect(BASE_STREAMS).toHaveLength(13);
 for(const source of ['ashby','careers360','jobber','jobsnet'])expect(PROVIDERS[source]).toBeUndefined();
 expect(STREAMS['workday/sysco']).toBeTruthy();expect(STREAMS['workday/lseg']).toBeUndefined();
 expect(PROVIDERS.xpressjobs.active).toBe(false);expect(PROVIDERS.xpressjobs.visible).toBe(false);expect(STREAMS['xpressjobs/technology']).toBeUndefined();
 expect(PROVIDERS.rooster.active).toBe(true);expect(STREAMS['rooster/technology'].expanded).toBe(true);
});
it('preserves old IDs, namespaces employer IDs and removes tracking parameters',()=>{
 expect(listingIdentity('https://itpro.lk/job/42/role/').id).toBe('itpro:42');
 expect(listingIdentity('https://jobs.lever.co/rws/same-id').id).not.toBe(listingIdentity('https://jobs.lever.co/weloglobal/same-id').id);
 expect(cleanListing('https://jobs.lever.co/rws/same-id?utm_source=test')).toBe('https://jobs.lever.co/rws/same-id');
 expect(cleanListing('https://governmentjobs.lk/vacancy_details.php?aid=abc%2B%2F%3D&tracking=remove')).toBe('https://governmentjobs.lk/vacancy_details.php?aid=abc%2B%2F%3D');
 for(const url of ['https://jobs.lever.co/unknown/id','https://jobs.smartrecruiters.com/Unknown/42','https://boards.greenhouse.io/unknown/jobs/42','https://user:secret@jobeka.lk/jobs/software-42'])expect(()=>listingIdentity(url)).toThrow();
});
it('reads an older status without requiring newly registered source entries',()=>{
 const status=reconcileSources(emptyFeed(),{},all(),stamp).status;
 for(const key of Object.keys(status.streams))if(!BASE_STREAMS.includes(key))delete status.streams[key];
 for(const key of Object.keys(status.providers))if(!['eight5','itpro','topjobs','rooster'].includes(key))delete status.providers[key];
 expect(()=>validateStatus(status)).not.toThrow();
});
it('gates new collectors without requests or marking a complete existing-source refresh failed',async()=>{
 const pending=await collectExpanded({enabled:false,keys:['jobeka/technology']});
 expect(pending['jobeka/technology'].outcome).toBe('pending');
 const next=reconcileSources(emptyFeed(),{},{...all(),...pending},stamp);expect(next.status.outcome).toBe('success');
});
it('retains failed-source jobs, first-seen dates, exact source provenance and prunes expired data',()=>{
 const results=all();results['lever/rws'].items=[{title:'Software Engineer',company:'Synthetic',listingUrl:'https://jobs.lever.co/rws/same-id',sriLankaEligible:true,postedAt:date}];
 const first=reconcileSources(emptyFeed(),{},results,stamp);
 const failed=reconcileSources(first.feed,first.ledger,{},'2026-12-11T11:00:00Z',first.status);
 expect(failed.feed.jobs).toEqual(first.feed.jobs);expect(sourceMembership(first.feed.jobs[0])).toEqual(['lever']);
 const expired=reconcileSources(first.feed,first.ledger,{},'2026-12-17T18:30:00Z',first.status);expect(expired.feed.jobs).toEqual([]);expect(expired.ledger.entries).toEqual({});
});
it('rejects a posting assigned to the wrong employer board',()=>{
 const results=all();results['lever/rws'].items=[{title:'Software Engineer',company:'Synthetic',listingUrl:'https://jobs.lever.co/weloglobal/same-id',postedAt:date}];
 const next=reconcileSources(emptyFeed(),{},results,stamp);expect(next.status.streams['lever/rws'].outcome).not.toBe('success');expect(next.feed.jobs).toEqual([]);
});
it('requires a real publication date and explicit Sri Lankan eligibility',()=>{
 for(const value of ['2026-12-10 12:00:00','2026-12-10T12:00:00',undefined,'yesterday'])expect(()=>sourceDate(value)).toThrow();
 expect(sourceDate('2026-12-10')).toEqual({postedOn:'2026-12-10'});expect(sourceDate(Date.parse(date))).toHaveProperty('postedAt');
 for(const [place,country] of [['Remote',''],['London','LK'],['Colombo','India'],['Remote US only','LK']])expect(localLocation(place,country)).toBe(false);
 expect(localLocation('Remote','LK')).toBe(true);
 expect(candidate({title:'Senior Software Engineer',sriLankaEligible:true},now)).toBe(false);
 expect(candidate({title:'Personal Secretary for Systems Engineer',sriLankaEligible:true,postedAt:date},now)).toBe(false);
 expect(candidate({title:'Software Engineer',postedAt:'2026-12-04T12:00:00Z',sriLankaEligible:true},now)).toBe(false);
});
it('reads embedded data without evaluating JavaScript and accepts identical duplicate JSON-LD',()=>{
 expect(embeddedJson('window.initialData = {"title":"escaped \\" quote }","nested":{"ok":true}}; evil()', 'window.initialData').nested.ok).toBe(true);
 const url='https://jobeka.lk/jobs/software-engineer-42',value=data({url});
 expect(jsonLdJob(ld(value)+ld(value),url).company).toBe('Synthetic');
 expect(()=>jsonLdJob(ld(value)+ld({...value,title:'Different'}),url)).toThrow();
 expect(()=>jsonLdJob(ld(data({datePosted:undefined})),url)).toThrow();
});
const lever=(id,extra={})=>({id,text:'Software Engineer',categories:{location:'Colombo',commitment:'Full-time'},country:'LK',createdAt:Date.parse(date),hostedUrl:`https://jobs.lever.co/rws/${id}`,applyUrl:`https://jobs.lever.co/rws/${id}/apply`,...extra});
it('collects Lever metadata while rejecting old, foreign, senior and structured internship records',async()=>{
 const rows=[lever('eligible'),lever('old',{createdAt:Date.parse('2026-12-01T10:00:00Z')}),lever('foreign',{country:'US'}),lever('senior',{text:'Senior Software Engineer'}),lever('intern',{categories:{location:'Colombo',commitment:'Internship'}})];
 const result=await collectAts(boardFor('lever','rws'),{now,request:{json:async()=>rows}});expect(result.items.map(i=>i.listingUrl)).toEqual(['https://jobs.lever.co/rws/eligible']);
 expect(JSON.stringify(result)).not.toMatch(/description|salary|contact/);
});
it('follows Lever pages and rejects overlapping eligible IDs',async()=>{
 const rows=Array.from({length:100},(_,i)=>lever(`job-${i}`)),calls=[];
 const result=await collectAts(boardFor('lever','rws'),{now,request:{json:async url=>{calls.push(url);return calls.length===1?rows:[];}}});expect(result.items).toHaveLength(100);expect(calls[1]).toContain('skip=100');
 await expect(collectAts(boardFor('lever','rws'),{now,request:{json:async()=>rows}})).rejects.toThrow();
});
it('uses Greenhouse first publication rather than its last update',async()=>{
 const row={id:42,title:'Software Engineer',location:{name:'Colombo'},first_published:'2026-11-01T00:00:00Z',updated_at:date,absolute_url:'https://boards.greenhouse.io/infuse/jobs/42'};
 let calls=0;const result=await collectAts(boardFor('greenhouse','infuse'),{now,request:{json:async()=>{calls++;return{jobs:[row]};}}});expect(result.items).toEqual([]);expect(calls).toBe(1);
});
it('checks SmartRecruiters country, employment and detail identity',async()=>{
 const row={id:'42',name:'Associate Software Engineer',location:{city:'Colombo',country:'lk'},releasedDate:date,typeOfEmployment:{label:'Full-time'},experienceLevel:{label:'Associate'}};
 const request={json:async url=>url.includes('?')?{content:[row],totalFound:1}:{...row,active:true,postingUrl:'https://jobs.smartrecruiters.com/IFS1/42-software-engineer',applyUrl:'https://example.com/apply'}};
 const result=await collectAts(boardFor('smartrecruiters','IFS1'),{request,now});expect(result.items).toHaveLength(1);expect(result.items[0].applyUrl).toBe('https://example.com/apply');
 request.json=async url=>url.includes('?')?{content:[row],totalFound:1}:{...row,id:'wrong'};
 await expect(collectAts(boardFor('smartrecruiters','IFS1'),{request,now})).rejects.toThrow();
});
it('handles Workday facets with no Sri Lanka value as a complete empty board',async()=>{
 const result=await collectAts(boardFor('workday','lseg'),{now,request:{json:async()=>({jobPostings:[],facets:[{facetParameter:'country',values:[{id:'us',descriptor:'United States'}]}]})}});expect(result.items).toEqual([]);
});
it('matches the HotJobs record ID and overrides misleading JSON-LD country metadata',()=>{
 const url='https://hotjobs.lk/jobs/software-engineer/42';
 const record={jobPostId:42,jobTitle:'Software Engineer',status:'Active',enumData:{country:['United Kingdom'],location:['London'],jobType:['Full Time']},isForeignJob:true};
 const flight=`<script>self.__next_f.push(${JSON.stringify([1,'1:'+JSON.stringify({job:record})+'\n'])})</script>`;
 const result=parseHotjobsDetail(ld(data({url}))+flight,url);expect(result.open).toBe(true);expect(result.item.sriLankaEligible).toBe(false);
 expect(()=>parseHotjobsDetail(ld(data({url}))+flight.replace('jobPostId\\":42','jobPostId\\":99'),url)).toThrow();
});
it('parses ikman creation timestamps instead of promoted/bumped dates',()=>{
 const url='https://ikman.lk/en/ad/software-engineer-colombo';
 const ad={slug:'software-engineer-colombo',title:'Software Engineer',status:'active',isLocalJob:true,location:{name:'Colombo'},adDate:date,lastBumpUpDate:'just now',properties:[{key:'company_name',value:'Synthetic'},{key:'employment',value:'Full Time'}]};
 const html=`window.initialData = ${JSON.stringify({adDetail:{data:{ad}}})};`;
 expect(parseIkmanDetail(html,url).item.postedAt).toBe(date);
 expect(()=>parseIkmanListing('window.initialData = {}')).toThrow();
});
it('reads JobEka next links and distinguishes an empty DreamJobs section from changed HTML',async()=>{
 const page='<title>JobEka</title><div class="job-list-item"><a href="/jobs/software-engineer-42"><h2>Software Engineer</h2></a>2026-12-20</div><a rel="next" href="?keyword=software&page=2">Next</a>';
 expect(parseJobekaListing(page,'https://jobeka.lk/jobs?keyword=software').next).toBe('https://jobeka.lk/jobs?keyword=software&page=2');
 const empty='<title>IT Software Jobs</title><p>Currently There are No Jobs in this Section.</p>';
 expect((await collectDreamjobs({request:async()=>empty,now})).complete).toBe(true);
 await expect(collectDreamjobs({request:async()=>'<title>Jobs</title>',now})).rejects.toThrow();
});
it('extracts GovernmentJobs publication dates without copying attachments or contacts',()=>{
 const html='<title>Government Job Vacancies</title><div class="grid-view product"><h5><a href="vacancy_details.php?aid=YWJj">Software Engineer - Synthetic Ministry</a></h5>Published Date: 2026-12-10 Closing Date: 2026-12-20 <a href="mailto:private@example.com">Email</a></div>';
 const row=parseGovernmentJobs(html)[0];expect(row.postedOn).toBe('2026-12-10');expect(row.company).toBe('Synthetic Ministry');expect(JSON.stringify(row)).not.toContain('private@');
});
it('traverses long JobEka history without mistaking a page cap for a complete scan',async()=>{
 let pages=0;const request=async input=>{
  const url=new URL(input),page=Number(url.searchParams.get('page')||1);if(url.searchParams.get('keyword')!=='engineer')return'<title>JobEka</title><p>No results found</p>';
  pages++;return `<title>JobEka</title><div class="job-list-item"><a href="/jobs/old-software-engineer-${page}"><h2>Software Engineer</h2></a> 2020-01-01</div>${page<161?`<a rel="next" href="?keyword=engineer&page=${page+1}">Next</a>`:''}`;
 };expect((await collectJobeka({request,now})).items).toEqual([]);expect(pages).toBe(161);
});
it('limits pool concurrency and contains individual collector errors',async()=>{
 let active=0,max=0;const tasks=Array.from({length:9},()=>async()=>{active++;max=Math.max(max,active);await new Promise(resolve=>setTimeout(resolve,1));active--;return{complete:true};});
 tasks.push(async()=>{throw new Error('private response');});const results=await runPool(tasks,4);expect(max).toBe(4);expect(results[9]).toMatchObject({complete:false,outcome:'partial'});expect(JSON.stringify(results)).not.toContain('private');
});
it('bounds requests and keeps downstream sites and credentials out of collection',async()=>{
 for(const url of ['https://example.com/jobs','https://jobeka.lk/admin','https://jobeka.lk/jobs?token=private','https://user:secret@jobeka.lk/jobs','http://jobeka.lk/jobs'])expect(()=>approvedTarget(url)).toThrow();
 let time=0,calls=0;const request=createExpandedTransport({wait:async ms=>{time+=ms;},clock:()=>time,deadline:100000,maxRequests:2,fetchImpl:async()=>{calls++;return new Response('{"jobs":[]}');}});
 await request('https://jobeka.lk/jobs');await request('https://jobeka.lk/jobs');await expect(request('https://jobeka.lk/jobs')).rejects.toThrow();expect(calls).toBe(2);
});
