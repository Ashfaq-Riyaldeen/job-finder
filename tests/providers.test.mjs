import { it, expect } from 'vitest';
import { parseItproFeed, parseItproDetail, collectItpro } from '../collector/itpro.mjs';
import { parseTopjobsPage, parseTopjobsDetail, collectTopjobs } from '../collector/topjobs.mjs';
import { createSourceTransport, SourceAccessError } from '../collector/source-transport.mjs';

const now=Date.parse('2026-12-08T06:30:00Z');
const xml=(items='')=>`<rss xmlns:dc="http://purl.org/dc/elements/1.1/"><channel><title>ITPro.lk - Jobs</title>${items}</channel></rss>`;
const entry=(id=1)=>`<item><title>Software Developer at Synthetic</title><dc:creator>Synthetic</dc:creator><link>https://itpro.lk/job/${id}/synthetic/</link><pubDate>Mon, 07 Dec 2026 12:00:00 +0530</pubDate><description>Not collected</description></item>`;
const detail=(extra={})=>`<link rel="canonical" href="https://itpro.lk/job/1/synthetic/"><script type="application/ld+json">${JSON.stringify({'@type':'JobPosting',title:'Software Developer',hiringOrganization:{name:'Synthetic'},datePosted:'2026-12-07T12:00:00+05:30',employmentType:'FULL_TIME',jobLocation:{address:{addressLocality:'Colombo',addressCountry:'LK'}},...extra})}</script>`;
const page=(title='Software Engineer',location='Colombo 3',extra='')=>`<title>topjobs | Vacancy Browse</title><p>1 page(s)</p><table><tr id="tr0" onclick="createAlert('0','DEFZZZ','00042','DEFZZZ','public-nonce')"><td>1</td><td>42</td><td><h2>${title}</h2><h1>Synthetic</h1></td><td>Not collected</td><td>Mon Dec 07 2026</td><td>Mon Dec 14 2026</td><td>${location}</td></tr></table>${extra}`;
it('reads only minimal RSS and structured detail fields',()=>{
 const feed=parseItproFeed(xml(entry()));expect(feed[0].title).toBe('Software Developer');expect(JSON.stringify(feed)).not.toContain('Not collected');
 const job=parseItproDetail(detail(),feed[0].listingUrl);expect(job).toMatchObject({company:'Synthetic',location:'Colombo',employmentType:'full-time',sriLankaEligible:true});
 expect(()=>parseItproFeed('<html>Not an RSS feed</html>')).toThrow();
 expect(()=>parseItproFeed(xml(entry()+entry()))).toThrow();
 expect(()=>parseItproDetail(detail(), 'https://itpro.lk/job/2/other/')).toThrow();
});
it('requires explicit Sri Lanka eligibility for remote listings and a source date',()=>{
 expect(parseItproDetail(detail({jobLocationType:'TELECOMMUTE',applicantLocationRequirements:{name:'LK'}}),'https://itpro.lk/job/1/synthetic/').sriLankaEligible).toBe(true);
 expect(parseItproDetail(detail({jobLocationType:'TELECOMMUTE'}),'https://itpro.lk/job/1/synthetic/').sriLankaEligible).toBe(false);
 expect(()=>parseItproDetail(detail({datePosted:undefined}),'https://itpro.lk/job/1/synthetic/')).toThrow();
});
it('isolates a broken ITPro category instead of falsely completing it',async()=>{
 const result=await collectItpro({now,request:async url=>new Response(url.includes('/rss/')?url.includes('software-engineering')?xml(entry()):xml():detail())});
 expect(result['itpro/software-engineering'].items).toHaveLength(1);
 const broken=await collectItpro({now,categories:['software-engineering','web-development'],request:async url=>new Response(url.includes('/rss/')?xml(entry()):'<html>Changed page</html>')});
 expect(broken['itpro/software-engineering'].complete).toBe(false);expect(broken['itpro/web-development'].complete).toBe(false);
});
it('follows public category pagination when RSS cannot cover the seven-day window',async()=>{
 const calls=[];const result=await collectItpro({now,categories:['software-engineering'],request:async url=>{calls.push(url);return new Response(url.includes('/rss/')?xml(Array.from({length:25},(_,i)=>entry(i+1)).join('')):url.includes('/jobs/')?`<h1>Software Engineering Jobs</h1><a href="/job/1/synthetic/">Job</a>${url.includes('?p=2')?'':'<a href="?p=2">Next</a>'}`:detail());}});
 expect(calls).toContain('https://itpro.lk/jobs/software-engineering/?p=2');expect(result['itpro/software-engineering'].complete).toBe(true);expect(result['itpro/software-engineering'].items).toHaveLength(1);
});
it('reads TopJobs opening dates without inventing times and removes session parameters',()=>{
 const item=parseTopjobsPage(page())[0];expect(item).toMatchObject({title:'Software Engineer',postedOn:'2026-12-07',closesOn:'2026-12-14',sriLankaEligible:true});
 expect(item).not.toHaveProperty('postedAt');expect(item.listingUrl).not.toContain('nonce');
 for(const location of ['Hyderabad','London','Remote','Dubai'])expect(parseTopjobsPage(page('Software Engineer',location))[0].sriLankaEligible).toBe(false);
 expect(()=>parseTopjobsPage(page().replace('1 page(s)','2 page(s)'))).toThrow();
 expect(()=>parseTopjobsPage(page().replace('Mon Dec 07 2026','not a date'))).toThrow();
 expect(parseTopjobsPage('<title>topjobs | Vacancy Browse</title><p>(0) Jobs</p>')).toEqual([]);
});
it('matches vacancy-count suffixes and exposes only real HTTP application links',()=>{
 expect(parseTopjobsDetail('<h3>Software Engineer</h3><a href="#form">Apply by email</a>','Software Engineer (1)')).toEqual({});
 expect(parseTopjobsDetail('<h3>Software Engineer</h3><a href="https://example.com/job/42/apply">Apply</a>','Software Engineer')).toEqual({applyUrl:'https://example.com/job/42/apply'});
 expect(()=>parseTopjobsDetail('<h3>Different job</h3>','Software Engineer')).toThrow();
});
it('completes a consistent TopJobs snapshot and rejects a changed one',async()=>{
 const good=await collectTopjobs({now,request:async url=>new Response(url.includes('/applicant/')?page():'<h3>Software Engineer</h3>')});
 expect(good['topjobs/software'].items).toHaveLength(1);
 let listingCalls=0;const partial=await collectTopjobs({now,request:async url=>new Response(url.includes('/applicant/')?(++listingCalls===1?page():page('Senior Software Engineer')):'<h3>Software Engineer</h3>')});
 expect(partial['topjobs/software'].complete).toBe(false);expect(partial['topjobs/software'].items).toEqual([]);
});
it('limits transport origins and spaces ITPro requests by ten seconds',async()=>{
 let time=0;const starts=[],delays=[];const request=createSourceTransport('itpro',{clock:()=>time,wait:async ms=>{delays.push(ms);time+=ms;},fetchImpl:async(url,options)=>{starts.push(time);expect(options.redirect).toBe('error');return new Response('ok');}});
 await request('https://itpro.lk/rss/software-engineering/');await request('https://itpro.lk/rss/web-development/');expect(starts).toEqual([0,10000]);
 for(const url of ['https://evil.test/rss/web-development/','https://itpro.lk/admin/','https://itpro.lk/rss/web-development/?token=secret'])await expect(request(url)).rejects.toThrow();
});
it('reports source security challenges without retrying them or exposing response bodies',async()=>{
 let calls=0;const request=createSourceTransport('itpro',{wait:async()=>{},fetchImpl:async()=>{calls++;return new Response('Never publish this source response',{status:403,headers:{'cf-mitigated':'challenge'}});}});
 await expect(request('https://itpro.lk/rss/software-engineering/')).rejects.toMatchObject({code:'SOURCE_CHALLENGE',message:'Source security challenge (HTTP 403)'});expect(calls).toBe(1);
 const result=await collectItpro({categories:['software-engineering'],request:async()=>{throw new SourceAccessError('SOURCE_CHALLENGE');}});
 expect(result['itpro/software-engineering']).toMatchObject({complete:false,reason:'security-challenge',items:[]});
});
