import { it, expect } from 'vitest';
import { parseCategoryPage, parseDetailPage, collectEight5, collectAllEight5 } from '../collector/eight5.mjs';
const base='https://eight5.lk/jobs/';
const card=(id,title='Software Engineer',type='Full-time')=>`<article><div><a href="/jobs/${id}">${title}</a><div><span class="font-bold">Synthetic Company</span></div></div><span class="rounded-full">Colombo</span><span class="rounded-full">${type}</span><span class="rounded-full">Senior (3+ yrs)</span><p>Description mentioning Technical Lead</p></article>`;
const page=(cards,total,more=false)=>`<h1>${total} active ${total===1?'job':'jobs'} found</h1>${cards}${more?'<button>Load more </button>':''}`;
const detail=(id,title='Software Engineer',extra={})=>`<script type="application/ld+json">${JSON.stringify({'@type':'JobPosting',url:base+id,title,datePosted:'2026-12-07T01:00:00.000Z',employmentType:'FULL_TIME',description:'Not published',...extra})}</script><a href="https://example.com/apply">Apply on source</a>`;
it('shares detail requests across source categories',async()=>{
 let details=0;
 const request=async input=>{const url=new URL(input);if(url.pathname==='/jobs/shared'){details++;return new Response(detail('shared','Cloud Engineer'));}const category=url.searchParams.get('category');return new Response(['cloud','devops'].includes(category)?page(card('shared','Cloud Engineer').replace('Senior (3+ yrs)','Mid (3+ yrs)'),1):page('',0));};
 const result=await collectAllEight5({request});expect(details).toBe(1);expect(Object.values(result.categories).every(c=>c.complete)).toBe(true);
});
it('parses minimal listing metadata without descriptions',()=>{
  expect(parseCategoryPage(page(card('one'),1)).items[0]).toEqual({title:'Software Engineer',company:'Synthetic Company',listingUrl:base+'one',location:'Colombo',employmentType:'Full-time',seniority:'Senior (3+ yrs)'});
  expect(parseCategoryPage(page('',0))).toMatchObject({total:0,items:[],hasMore:false});
});
it.each([0,1,2])('accepts the source count heading for %i listings',total=>{
 const cards=Array.from({length:total},(_,index)=>card(`job-${index}`)).join('');
 expect(parseCategoryPage(page(cards,total))).toMatchObject({total,items:expect.any(Array),hasMore:false});
 expect(parseCategoryPage(page(cards,total)).items).toHaveLength(total);
});
it('accepts comma-separated totals without treating a partial page as complete',()=>{
 const html=page(card('one'),1000,true).replace('1000 active','1,000 active');
 expect(parseCategoryPage(html)).toMatchObject({total:1000,hasMore:true,items:[expect.any(Object)]});
});
it('completes a single eligible Cloud listing and verifies its final snapshot',async()=>{
 const calls=[],html=page(card('one','Cloud Engineer').replace('Senior (3+ yrs)','Mid (3+ yrs)'),1);
 const result=await collectEight5({category:'cloud',request:async url=>{calls.push(url);return new Response(url.includes('/jobs/one')?detail('one','Cloud Engineer'):html);}});
 expect(result).toMatchObject({outcome:'success',complete:true,items:[expect.objectContaining({title:'Cloud Engineer',postedAt:'2026-12-07T01:00:00.000Z'})]});
 expect(calls).toHaveLength(3);expect(calls[2]).toContain('category=cloud&posted=week&page=1');
});
it.each(['Senior Cloud Engineer','Cloud Engineer / Intern'])('completes a successful empty Cloud refresh when its sole listing is %s',async title=>{
 const calls=[],html=page(card('one',title),1);
 const result=await collectEight5({category:'cloud',request:async url=>{calls.push(url);return new Response(html);}});
 expect(result).toMatchObject({outcome:'success',complete:true,items:[],observations:[expect.objectContaining({title})]});
 expect(calls).toHaveLength(2);expect(calls.every(url=>new URL(url).pathname==='/jobs')).toBe(true);
});
it('rejects inconsistent, duplicated or changed category structures',()=>{
  for(const html of ['<h1>Access denied</h1>','<h1>1 active job found extra</h1>','<h1>one active job found</h1>',page(card('one')+card('one'),2),page('',2)])expect(()=>parseCategoryPage(html)).toThrow();
});
it('extracts real source dates and application links only',()=>{
  expect(parseDetailPage(detail('one'),base+'one','Software Engineer')).toEqual({postedAt:'2026-12-07T01:00:00.000Z',employmentType:'full-time',applyUrl:'https://example.com/apply'});
  expect(parseDetailPage(detail('one').replace('https://example.com/apply','mailto:private@example.com'),base+'one','Software Engineer')).not.toHaveProperty('applyUrl');
  expect(()=>parseDetailPage(detail('other'),base+'one','Software Engineer')).toThrow();
  expect(()=>parseDetailPage(detail('one','Software Engineer',{datePosted:'yesterday'}),base+'one','Software Engineer')).toThrow();
});
it('collects cumulative pages and filters before detail requests',async()=>{
  const calls=[];const complete=page(card('one')+card('two','Graduate Software Engineer')+card('three','Lead Software Engineer'),3);
  const request=async url=>{calls.push(url);return new Response(url.includes('/jobs/one')?detail('one'):url.includes('/jobs/two')?detail('two','Graduate Software Engineer'):url.includes('page=')?complete:page(card('one'),3,true));};
  const result=await collectEight5({request});
  expect(result).toMatchObject({outcome:'success',complete:true});expect(result.items).toHaveLength(2);expect(calls.some(url=>url.includes('/jobs/three'))).toBe(false);expect(calls[1]).toContain('page=3');
});
it('vetoes structured internships and checks the final snapshot',async()=>{
  const initial=page(card('one'),1);let pages=0;
  const request=async url=>new Response(url.includes('/jobs/one')?detail('one','Software Engineer',{employmentType:'INTERN'}):(++pages===1?initial:initial));
  expect((await collectEight5({request})).items).toEqual([]);
  let count=0;const changed=async url=>new Response(url.includes('/jobs/one')?detail('one'):(++count===1?initial:page('',0)));
  expect(await collectEight5({request:changed})).toMatchObject({complete:false,outcome:'partial'});
});
it('preserves completeness on legitimate empty results and fails closed on errors',async()=>{
  expect(await collectEight5({request:async()=>new Response(page('',0))})).toMatchObject({complete:true,items:[]});
  expect(await collectEight5({request:async()=>{throw new Error('Network error');}})).toMatchObject({complete:false});
  expect(await collectEight5({request:async()=>new Response(page(card('one'),2,true))})).toMatchObject({complete:false});
});
