import { it, expect } from 'vitest';
import { collectItpro, itproPostedAt, itproSriLankaLocation, ITPRO_SEARCH_TERMS } from '../collector/itpro.mjs';
import { ITPRO_CATEGORIES } from '../shared/sources.mjs';
import { emptyFeed } from '../shared/feed.mjs';
import { reconcileSources } from '../collector/multi-pipeline.mjs';
import { SourceAccessError } from '../collector/source-transport.mjs';

const now=Date.parse('2026-12-10T12:00:00Z');
const row=(id=1,extra={})=>({id,title:'Software Engineer',company:'Synthetic',created_on:'2026-12-10 11:51:24',type:'Full-time',type_var_name:'fulltime',location:'Colombo',job_url:`https://itpro.lk/job/${id}/synthetic/`,...extra});
const detail=(id=1,extra={})=>({id,title:'Software Engineer',company:'Synthetic',created_on:'2026-12-10 11:51:24',type_id:1,category_id:21,description:'Never published',website:'https://example.com/company-home',email:'never published',...extra});
const page=(jobs=[],number=1,more=false)=>({jobs,page:number,per_page:50,count:jobs.length,has_more:more});
const mock=(read=()=>page(),get=(id)=>detail(id))=>{const calls=[];return{calls,client:{async callTool(name,args){calls.push({name,args});return name==='search_jobs'?read(args):get(args.job_id);},stats:()=>({requests:calls.length,elapsedMs:0})}};};
it('covers eligible role nouns and converts the source timezone without inventing discovery dates',()=>{
 for(const title of ['Software Engineer','Web Developer','Systems Administrator','Azure Consultant','Data Analyst','Data Scientist','SOC Specialist','SRE'])expect(ITPRO_SEARCH_TERMS.some(term=>title.toLowerCase().includes(term))).toBe(true);
 expect(itproPostedAt('2026-12-10 11:51:24')).toBe('2026-12-10T11:51:24+05:30');
 for(const value of ['2026-02-30 12:00:00','yesterday','2026-12-10T11:51:24'])expect(()=>itproPostedAt(value)).toThrow();
 expect(itproSriLankaLocation('Remote')).toBe(true);expect(itproSriLankaLocation('Colombo')).toBe(true);
 for(const value of ['Remote US only','Hyderabad','Singapore','Unknown'])expect(itproSriLankaLocation(value)).toBe(false);
});
it('uses returned pagination through old relevance-ranked pages, deduplicates searches and maps only supplied categories',async()=>{
 const old=row(2,{created_on:'2026-11-01 12:00:00'});const m=mock(({query,page:number})=>query==='engineer'?number===1?page([old],1,true):page([row(1)],2):query==='developer'?page([row(1)]):page());
 const result=await collectItpro({client:m.client,now});expect(result['itpro/software-engineering'].items).toHaveLength(1);
 expect(m.calls.filter(x=>x.name==='get_job_details')).toHaveLength(1);expect(m.calls.some(x=>x.args.page===2)).toBe(true);
 expect(Object.values(result).every(stream=>stream.complete)).toBe(true);
 expect(JSON.stringify(result)).not.toMatch(/Never published|never published|company-home|description|website/);
 expect(result['itpro/software-engineering'].items[0]).not.toHaveProperty('applyUrl');
 const next=reconcileSources(emptyFeed(),{},result,'2026-12-10T12:00:00Z');expect(next.feed.jobs[0].id).toBe('itpro:1');
 const again=reconcileSources(next.feed,next.ledger,result,'2026-12-10T13:00:00Z',next.status);expect(again.feed.jobs[0].firstSeenAt).toBe('2026-12-10T12:00:00Z');
});
it('maps all five configured categories and structured employment types',async()=>{
 const rows=[row(1),row(2,{title:'Web Developer'}),row(3,{title:'Systems Administrator'}),row(4,{title:'Cloud Engineer',location:'Remote'}),row(5,{title:'Data Scientist'})];
 const categories=[21,42,37,44,18];const m=mock(({query})=>query==='engineer'?page(rows):page(),id=>detail(id,{title:rows[id-1].title,category_id:categories[id-1]}));
 const result=await collectItpro({client:m.client,now});
 for(const category of ITPRO_CATEGORIES)expect(result[`itpro/${category}`]).toMatchObject({outcome:'success',complete:true,items:[expect.any(Object)]});
});
it('excludes structured internships, senior-only titles, leadership, foreign and expired records',async()=>{
 const rows=[row(1,{type:'Internship',type_var_name:'internship'}),row(2,{title:'Senior Software Engineer'}),row(3,{title:'Technical Lead / Software Engineer'}),row(4,{title:'Software Engineer / Intern'}),row(5,{location:'London'}),row(6,{created_on:'2026-12-03 23:59:59'}),row(7,{created_on:'2026-12-11 00:00:00'})];
 const m=mock(({query})=>query==='engineer'?page(rows):page());const result=await collectItpro({client:m.client,now});expect(Object.values(result).every(x=>x.complete&&!x.items.length)).toBe(true);expect(m.calls.some(x=>x.name==='get_job_details')).toBe(false);
});
it('rejects incomplete pagination, repeated pages and missing required metadata',async()=>{
 const variants=[()=>({jobs:[],has_more:true,page:1,per_page:50,count:0}),({page:n})=>page([row()],n,true),()=>page([row(1,{type:undefined})]),()=>page([row(1,{created_on:undefined})])];
 for(const read of variants){const m=mock(read);const result=await collectItpro({client:m.client,now});expect(Object.values(result).every(x=>!x.complete&&x.outcome==='partial'&&!x.items.length)).toBe(true);}
});
it('retries one changed search and requires consistent detail identity, timestamps and type',async()=>{
 let reads=0;const m=mock(({query,page:n})=>query==='engineer'?(++reads===1?page([row()],n,true):reads===2?page([row()],n,false):page([row()],n,false)):page());
 expect((await collectItpro({client:m.client,now}))['itpro/software-engineering'].complete).toBe(true);
 for(const changed of [{id:99},{type_id:4},{created_on:'2026-12-10 12:00:00'},{title:'Different role'}]){const bad=mock(()=>page([row()]),id=>detail(id,changed));expect((await collectItpro({client:bad.client,now}))['itpro/software-engineering'].complete).toBe(false);}
});
it('does not collect eligible titles from unconfigured categories',async()=>{
 const m=mock(()=>page([row()]),id=>detail(id,{category_id:41}));const result=await collectItpro({client:m.client,now});expect(Object.values(result).every(x=>x.complete&&!x.items.length)).toBe(true);
});
it('preserves prior data during interface failure and reports security challenges safely',async()=>{
 const m=mock(()=>page([row()]));const good=await collectItpro({client:m.client,now});const first=reconcileSources(emptyFeed(),{},good,'2026-12-10T12:00:00Z');
 const events=[];const failed=await collectItpro({client:{callTool:async()=>{throw new SourceAccessError('SOURCE_CHALLENGE');}},now,diagnostic:event=>events.push(event)});
 const next=reconcileSources(first.feed,first.ledger,failed,'2026-12-10T13:00:00Z',first.status);expect(next.feed.jobs).toEqual(first.feed.jobs);expect(next.status.streams['itpro/software-engineering'].message).toContain('HTTP 403');
 expect(events[0]).toEqual({stage:'incomplete',code:'SOURCE_CHALLENGE'});
 const recovered=reconcileSources(next.feed,next.ledger,good,'2026-12-10T14:00:00Z',next.status);
 for(const category of ITPRO_CATEGORIES)expect(recovered.status.streams[`itpro/${category}`]).toMatchObject({outcome:'success',lastSuccessfulRefreshAt:'2026-12-10T14:00:00Z',message:'Complete refresh.'});
 expect(recovered.feed.jobs[0].firstSeenAt).toBe(first.feed.jobs[0].firstSeenAt);
});
