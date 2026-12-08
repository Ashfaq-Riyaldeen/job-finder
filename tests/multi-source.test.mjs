import { it, expect } from 'vitest';
import { emptyFeed, validateFeed, validateStatus } from '../shared/feed.mjs';
import { STREAMS, listingIdentity, cleanListing } from '../shared/sources.mjs';
import { reconcileSources } from '../collector/multi-pipeline.mjs';
import { validateLedger } from '../shared/feed-v3.mjs';
import { makeJob } from '../shared/feed-v3.mjs';
import { assertMultiPublication } from '../collector/publication.mjs';

const now='2026-12-08T06:30:00.000Z';
const good=items=>({outcome:'success',complete:true,items});
const all=()=>Object.fromEntries(Object.keys(STREAMS).map(key=>[key,good([])]));
const item=(id,title='Software Engineer',source='eight5')=>({title,company:'Synthetic Company',listingUrl:source==='itpro'?`https://itpro.lk/job/${id}/synthetic/`:`https://eight5.lk/jobs/${id}`,postedAt:'2026-12-07T02:00:00Z',description:'Not stored',email:'not stored'});

it('migrates the legacy feed, preserves known first-seen values and discards unbounded orphan IDs',()=>{
 const listing=item('old');const first='2026-12-07T10:00:00Z';
 const previous={...emptyFeed(),lastSuccessfulRefreshAt:first,jobs:[{...listing,id:listing.listingUrl,firstSeenAt:first,levels:['regular']}]};
 const next=reconcileSources(previous,{[listing.listingUrl]:first,'unbounded-old-id':'2020-01-01T00:00:00Z'},{},now);
 expect(next.feed.jobs[0].firstSeenAt).toBe(first);expect(next.feed.schemaVersion).toBe(3);
 expect(Object.keys(next.ledger.entries)).toEqual(['eight5:old']);validateFeed(next.feed);validateStatus(next.status);
});
it('recovers a legacy first-seen date when a current source establishes the job is within retention',()=>{
 const known=item('previously-seen'),first='2026-12-06T01:47:00Z';
 const next=reconcileSources(emptyFeed(),{[known.listingUrl]:first,'unknown-orphan':'2020-01-01T00:00:00Z'},{'eight5/software_engineering':good([known])},now);
 expect(next.feed.jobs[0].firstSeenAt).toBe(first);
 expect(next.ledger.entries).toEqual({'eight5:previously-seen':{firstSeenAt:first,postedOn:'2026-12-07'}});
});
it('keeps multiple memberships and deduplicates proven cross-source references',()=>{
 const results=all();results['eight5/software_engineering']=good([{...item('mirror'),applyUrl:'https://itpro.lk/job/42/synthetic/'}]);
 results['itpro/software-engineering']=good([item('42','Software Developer','itpro')]);
 const next=reconcileSources(emptyFeed(),{},results,now);
 expect(next.feed.jobs).toHaveLength(1);expect(next.feed.jobs[0].sourceRecords).toHaveLength(2);
 expect(next.feed.jobs[0]).toMatchObject({id:'itpro:42',source:'itpro',title:'Software Developer'});
 expect(JSON.stringify(next.feed)).not.toMatch(/Not stored|not stored|description|email/);
 const repeated=reconcileSources(next.feed,next.ledger,results,'2026-12-08T07:30:00Z',next.status);
 expect(repeated.feed.jobs[0].firstSeenAt).toBe(now);validateLedger(repeated.ledger);
});
it('resolves a chain of original listing links and preserves discovery time after a mirror disappears',()=>{
 const results=all();results['eight5/software_engineering']=good([{...item('mirror'),applyUrl:'https://itpro.lk/job/42/synthetic/'}]);
 results['itpro/software-engineering']=good([{...item('42','Software Developer','itpro'),applyUrl:'https://www.topjobs.lk/employer/JobAdvertismentServlet?jc=00099'}]);
 const a=reconcileSources(emptyFeed(),{},results,now);expect(a.feed.jobs).toHaveLength(1);expect(a.feed.jobs[0].id).toBe('topjobs:99');
 const b=reconcileSources(a.feed,a.ledger,{...results,'eight5/software_engineering':good([])},'2026-12-08T08:30:00Z',a.status);
 expect(b.feed.jobs[0].firstSeenAt).toBe(now);expect(b.feed.jobs[0].source).toBe('itpro');
});
it('retains failed sources while refreshing healthy sources and removes only confirmed disappearances',()=>{
 const results=all();results['eight5/devops']=good([item('cross','Cloud Engineer')]);results['eight5/cloud']=good([item('cross','Cloud Engineer')]);results['itpro/software-engineering']=good([item('3','Software Developer','itpro')]);
 const a=reconcileSources(emptyFeed(),{},results,now);
 const next={...all(),'eight5/cloud':{complete:false},'itpro/software-engineering':{complete:false}};
 const b=reconcileSources(a.feed,a.ledger,next,'2026-12-08T07:30:00Z',a.status);
 expect(b.status.outcome).toBe('partial');expect(b.feed.jobs).toHaveLength(2);
 expect(b.feed.jobs.find(job=>job.id==='eight5:cross').sourceRecords[0].sourceCategories).toEqual(['eight5/cloud']);
 expect(b.status.streams['itpro/software-engineering'].lastSuccessfulRefreshAt).toBe(now);
 const c=reconcileSources(b.feed,b.ledger,all(),'2026-12-08T08:30:00Z',b.status);
 expect(c.feed.jobs).toEqual([]);expect(Object.keys(c.ledger.entries)).toHaveLength(2);
});
it('expires jobs and ledger entries even when every source fails, retaining still-valid data and refresh timestamps',()=>{
 const results=all();results['eight5/software_engineering']=good([{...item('expires'),postedAt:'2026-12-02T00:00:00+05:30'},item('retained')]);
 const a=reconcileSources(emptyFeed(),{},results,now);
 const b=reconcileSources(a.feed,a.ledger,{},'2026-12-08T18:30:00Z',a.status);
 expect(b.feed.jobs.map(job=>job.id)).toEqual(['eight5:retained']);expect(Object.keys(b.ledger.entries)).toEqual(['eight5:retained']);
 expect(b.status.outcome).toBe('failed');expect(b.feed.lastSuccessfulRefreshAt).toBe(now);expect(b.feed.jobs[0].firstSeenAt).toBe(now);
});
it('rejects unsafe and conflicting updates without removing good results',()=>{
 const results=all();results['eight5/software_engineering']=good([item('safe')]);const a=reconcileSources(emptyFeed(),{},results,now);
 for(const items of [[{...item('safe'),applyUrl:'javascript:bad'}],[item('safe'),{...item('safe'),company:'Conflicting'}]]){
  const b=reconcileSources(a.feed,a.ledger,{'eight5/software_engineering':good(items)},now,a.status);
  expect(b.status.streams['eight5/software_engineering'].outcome).not.toBe('success');expect(b.feed.jobs[0].company).toBe('Synthetic Company');
 }
 const changed=reconcileSources(a.feed,a.ledger,{'eight5/fullstack':{...good([]),observations:[item('safe','Senior Software Engineer')]}},now,a.status);
 expect(changed.feed.jobs).toHaveLength(0);
});
it('validates publication provenance and keeps unsupported sources out of production',()=>{
 const results=all();results['eight5/software_engineering']=good([item('safe')]);const a=reconcileSources(emptyFeed(),{},results,now);
 const corrupt=structuredClone(a.feed);corrupt.jobs[0].sourceRecords[0].credential='never accepted';
 expect(()=>validateFeed(corrupt)).toThrow();expect(a.status.providers.rooster.active).toBe(false);
 expect(()=>listingIdentity('https://itpro.lk/job/1/../../admin/')).toThrow();
 expect(()=>listingIdentity('https://user:secret@itpro.lk/job/1/slug/')).toThrow();
 expect(cleanListing('https://www.topjobs.lk/employer/JobAdvertismentServlet?jc=00042&ac=DEFZZZ&session=private')).not.toContain('session');
 expect(listingIdentity('https://www.topjobs.lk/employer/JobAdvertismentServlet?jc=00042')).toEqual({source:'topjobs',id:'topjobs:42'});
});
it('allows retention-only publishing on total failure but rejects additions or edits',()=>{
 const results=all();results['eight5/software_engineering']=good([item('safe')]);const a=reconcileSources(emptyFeed(),{},results,now);
 const b=reconcileSources(a.feed,a.ledger,{},'2026-12-09T06:30:00Z',a.status);
 expect(()=>assertMultiPublication(a.feed,a.ledger,a.status,b.feed,b.ledger,b.status)).not.toThrow();
 const altered=structuredClone(b.feed);altered.jobs[0]=makeJob(altered.jobs[0].sourceRecords.map(record=>({...record,company:'Unauthorized edit'})));
 expect(()=>assertMultiPublication(a.feed,a.ledger,a.status,altered,b.ledger,b.status)).toThrow(/retention/);
 const removed={...b.feed,jobs:[]};expect(()=>assertMultiPublication(a.feed,a.ledger,a.status,removed,b.ledger,b.status)).toThrow(/retention/);
});
it('publishes a clear source-unavailable reason while healthy providers continue',()=>{
 const results=all();results['itpro/software-engineering']={complete:false,outcome:'partial',reason:'security-challenge',items:[]};results['eight5/software_engineering']=good([item('healthy')]);
 const next=reconcileSources(emptyFeed(),{},results,now);expect(next.feed.jobs).toHaveLength(1);expect(next.status.streams['itpro/software-engineering'].message).toContain('HTTP 403');expect(next.status.outcome).toBe('partial');
});
