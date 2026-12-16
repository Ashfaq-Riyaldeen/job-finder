import { it, expect } from 'vitest';
import { sourceRequest, collectXpress, collectWorkday, collectJobnest, jobnestCards, xpressDate, workdayPath } from '../collector/new-sources.mjs';
import { boardFor, BOARDS } from '../shared/boards.mjs';
import { PROVIDERS, listingIdentity, STREAMS } from '../shared/sources.mjs';
import { reconcileSources } from '../collector/multi-pipeline.mjs';
import { emptyFeed, validateStatus } from '../shared/feed.mjs';
const now=Date.parse('2026-12-16T10:00:00Z');
it('restricts source targets, bodies, headers and retired employer access',()=>{
 for(const [source,url,options]of [
 ['xpressjobs','https://xpress.jobs/api/jobs/allSectors',{headers:{Cookie:'fake'}}],
 ['jobnest','https://www.jobnest.lk/curd/curd_favorite_jobs.php',{}],
 ['workday/sysco','https://sysco.wd5.myworkdayjobs.com/wday/cxs/sysco/syscocareers/jobs',{}],
 ['workday/jll','https://jll.wd1.myworkdayjobs.com/wday/cxs/jll/jllcareers/jobs',{}],
 ['xpressjobs','https://xpress.jobs:8443/api/jobs/allSectors',{}],
 ['xpressjobs','https://xpress.jobs/api/jobs/allSectors#fragment',{}]])expect(()=>sourceRequest(source,url,options)).toThrow();
 for(const p of ['/job/../admin','/job/a/%2Fsecret','/job/a/id?token=secret','//evil/job/a/id'])expect(()=>workdayPath(p)).toThrow();
 expect(BOARDS.filter(b=>b.source==='workday').map(b=>b.id)).toEqual(['lseg','sysco']);
});
it('reads top-level Xpress dates, ignores null list dates and ambiguous published flags',async()=>{
 const row={jobId:42,jobTitle:'Cloud Engineer',locations:'Colombo',jobType:'Full-time',recordCount:1,createdDate:null};
 const urls=[];const request={json:async url=>{urls.push(url);sourceRequest('xpressjobs',url);return url.includes('allSectors')?[{sectorId:30,friendlyName:'it'}]:url.includes('searchJobs')?[row]:{jobId:42,jobTitle:row.jobTitle,createdDate:'2026-12-16T00:00:00',jobItem:{...row,published:false,archived:false,organizationName:'Synthetic',expiryDateOnWebsite:'2026-12-30T00:00:00'}};}};
 const result=await collectXpress({request,now});expect(result.items).toHaveLength(1);expect(result.items[0].postedAt).toBe('2026-12-16T00:00:00+05:30');expect(urls[1]).toContain('postedIn=7');
 expect(()=>xpressDate(null)).toThrow();expect(()=>xpressDate('2026-02-31T00:00:00')).toThrow();
});
it('preserves explicit offsets and expires old Xpress listings despite server membership',async()=>{
 expect(xpressDate('2026-12-16T00:00:00Z')).toEqual({postedAt:'2026-12-16T00:00:00Z'});
 const request={json:async url=>url.includes('allSectors')?[{sectorId:30,friendlyName:'it'}]:url.includes('searchJobs')?[{jobId:42,jobTitle:'Software Engineer',locations:'Colombo',recordCount:1}]:{jobId:42,jobTitle:'Software Engineer',createdDate:'2026-12-01T10:00:00',jobItem:{jobId:42,locations:'Colombo'}}};
 expect((await collectXpress({request,now})).items).toEqual([]);
});
it('uses the fixed Sysco location facet and absolute detail dates',async()=>{
 const b=boardFor('workday','sysco'),path='/job/Sri-Lanka/Software-Engineer_R42';
 const request={json:async(url,opts)=>{sourceRequest('workday/sysco',url,opts);return url.endsWith('/jobs')?{total:1,jobPostings:[{title:'Software Engineer',externalPath:path}]}:{jobPostingInfo:{title:'Software Engineer',jobReqId:'R42',location:'Colombo',country:{descriptor:'Sri Lanka'},startDate:'2026-12-16',timeType:'Full time'}};}};
 const result=await collectWorkday(b,{request,now});expect(result.items[0]).toMatchObject({postedOn:'2026-12-16',company:'Sysco LABS'});
 expect(listingIdentity(result.items[0].listingUrl).id).toBe('workday:sysco:R42');
});
const card=(id,title='Mobile App Developer')=>`<article class="job-card" onclick="viewVacancy(event, ${id});"><h3 class="job-title">${title}</h3>Posted: 15 Dec 2026</article>`;
it('parses JobNest handlers as literals, validates dates and handles explicit empty pages',()=>{
 expect(jobnestCards(card(42))[0]).toEqual({id:42,title:'Mobile App Developer',postedOn:'2026-12-15'});
 expect(jobnestCards('No vacancies found.')).toEqual([]);
 expect(()=>jobnestCards('<div>'.repeat(110)+card(42)+'</div>'.repeat(110))).toThrow();
 expect(()=>jobnestCards('<h1>Verify you are human</h1><script>"No vacancies found."</script>')).toThrow();
 for(const html of ['<p>Error</p>',card(1).replace('15 Dec','31 Feb'),card(1).replace('viewVacancy(event, 1);','eval(secret)')])expect(()=>jobnestCards(html)).toThrow();
});
it('collects JobNest mobile roles and malformed full-stack spelling without submitting forms',async()=>{
 const request=async(url,opts)=>{sourceRequest('jobnest',url,opts);if(opts)return opts.body.category==='it-software'?card(42):'No vacancies found.';
 return '<h2>Mobile App Developer</h2> Synthetic | Full Time Colombo, Sri Lanka | Job Ref No: 42 | Closing Date : 2027-01-01 <form>private applicant fields</form>';};
 const result=await collectJobnest({request,now});expect(result.items).toHaveLength(1);expect(result.items[0].company).toBe('Synthetic');expect(JSON.stringify(result)).not.toContain('private');
 const first=reconcileSources(emptyFeed(),{},{'jobnest/technology':result},new Date(now).toISOString());expect(first.feed.jobs).toHaveLength(1);
});
it('accepts old retired-provider status without restoring public configuration',()=>{
 const status=reconcileSources(emptyFeed(),{},{},new Date(now).toISOString()).status;
 for(const source of ['ashby','careers360','jobber','jobsnet']){status.providers[source]={active:false,message:'Historical unavailable'};expect(PROVIDERS[source]).toBeUndefined();}
 expect(()=>validateStatus(status)).not.toThrow();status.providers.jobsnet.active=true;expect(()=>validateStatus(status)).toThrow();
 expect(STREAMS['workday/lseg']).toBeUndefined();
});
