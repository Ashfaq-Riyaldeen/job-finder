import { it, expect } from 'vitest';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { refresh } from '../collector/refresh.mjs';
import { readSourceStatus } from '../collector/source-status.mjs';
import { collectRooster, probeRooster, roosterDate, ROOSTER_PUBLICATION } from '../collector/rooster.mjs';
import { collectExpandedStream } from '../collector/expanded-sources.mjs';
import { reconcileSources } from '../collector/multi-pipeline.mjs';
import { emptyFeed, validateStatus } from '../shared/feed.mjs';
import { ROOSTER_SEARCH, createRoosterTransport, roosterRequest, publicAddress, parseRoosterJson, RoosterError } from '../collector/rooster-transport.mjs';
import { PROVIDERS, STREAMS, listingIdentity } from '../shared/sources.mjs';
import { approvedTarget } from '../collector/expanded-common.mjs';

const now=Date.parse('2026-12-16T10:00:00Z');
const publication={field:'created_at',meaning:'publication',offset:'Z',evidence:'https://example.com/synthetic-contract'};
const row=(id,extra={})=>({id,title:'Software Engineer',company_name:'Synthetic',location:'Colombo, Sri Lanka',job_type:'Full-time',class:'Regular',created_at:'2026-12-16 06:00:00',updated_at:Object.hasOwn(extra,'created_at')?extra.created_at:'2026-12-16 06:00:00',...extra});
const page=(rows,count=rows.length)=>({body:{data:rows,count}});
const body={query:[],limit:50,page:1,filters:{country:'Sri Lanka'}};
it('registers owner-confirmed publication policy and still guards an absent policy',async()=>{
 expect(PROVIDERS.rooster.active).toBe(true);expect(STREAMS['rooster/technology'].source).toBe('rooster');
 expect(ROOSTER_PUBLICATION).toMatchObject({field:'updated_at',offset:'+05:30',basis:'matched-source-display'});
 expect(await collectRooster({publication:null,request:{json:()=>{throw new Error('must not request');}}})).toMatchObject({outcome:'pending',complete:false,items:[]});
});
it('maps only summary metadata and validates location, employment, seniority and age',async()=>{
 const rows=[row(1,{description:'<script>steal()</script>',applyUrl:'https://evil.example',company_logo_url:'file:///private'}),
 row(2,{location:'India'}),row(3,{title:'Senior Software Engineer'}),row(4,{job_type:'Internship'}),
 row(5,{created_at:'2026-12-01 10:00:00',updated_at:'2026-12-16 09:00:00'}),row(6,{location:'Remote'})];
 const result=await collectRooster({request:{json:async()=>page(rows)},now,publication});
 expect(result.items).toHaveLength(1);expect(result.items[0].listingUrl).toBe('https://rooster.jobs/jobs/1');
 expect(JSON.stringify(result)).not.toMatch(/description|applyUrl|logo|steal|evil/);
});
it('exhausts updated-ordered pages without stopping on old jobs',async()=>{
 const first=Array.from({length:50},(_,i)=>row(i+1,{created_at:'2020-01-01 00:00:00'})),calls=[];
 const result=await collectRooster({request:{json:async(url,options)=>{calls.push(options.body.page);return calls.length===1?page(first,51):page([row(51)],51);}},now,publication});
 expect(calls).toEqual([1,2]);expect(result.items).toHaveLength(1);
});
it.each(['duplicate','changed-total','empty','short','cap'])('rejects incomplete pagination: %s',async mode=>{
 let calls=0;const request={json:async()=>{calls++;const total=mode==='cap'?1300:51;
 if(calls===1)return page(Array.from({length:50},(_,i)=>row(i+1)),total);
 if(mode==='duplicate')return page([row(1)],total);
 if(mode==='changed-total')return page([row(51)],52);
 if(mode==='empty')return page([],total);
 if(mode==='short')return page([row(51)],60);
 return page(Array.from({length:50},(_,i)=>row((calls-1)*50+i+1)),total);}};
 await expect(collectRooster({request,now,publication})).rejects.toMatchObject({code:'pagination'});
 expect(calls).toBeLessThanOrEqual(25);
});
it('rejects invalid IDs, fields, missing dates and undocumented date interpretations',async()=>{
 for(const bad of [row('1'),row(0),row(1,{title:'x'.repeat(301)}),row(1,{created_at:undefined}),row(1,{created_at:'2026-02-31 10:00:00'})])
 await expect(collectRooster({request:{json:async()=>page([bad])},now,publication})).rejects.toThrow();
 for(const definition of [{}, {...publication,meaning:'creation'}, {...publication,offset:undefined}])expect(()=>roosterDate(row(1),definition)).toThrow();
});
it('handles Sri Lankan midnight and expires after seven local calendar dates',async()=>{
 const request={json:async()=>page([row(1,{created_at:'2026-12-09 18:30:00'})])};
 expect((await collectRooster({request,now:Date.parse('2026-12-16T18:29:59Z'),publication})).items).toHaveLength(1);
 expect((await collectRooster({request,now:Date.parse('2026-12-16T18:30:00Z'),publication})).items).toHaveLength(0);
});
it('uses +05:30 independently of machine timezone, preserves explicit offsets, and ignores industry class',async()=>{
 expect(roosterDate(row(1,{created_at:'2026-12-16 00:00:00'}),ROOSTER_PUBLICATION)).toEqual({postedAt:'2026-12-16T00:00:00+05:30'});
 expect(Date.parse(roosterDate(row(1,{created_at:'2026-12-16 00:00:00'}),ROOSTER_PUBLICATION).postedAt)).toBe(Date.parse('2026-12-15T18:30:00Z'));
 expect(roosterDate(row(1,{created_at:'2026-12-16T06:00:00Z'}),ROOSTER_PUBLICATION).postedAt).toBe('2026-12-16T06:00:00Z');
 const result=await collectRooster({now,request:{json:async()=>page([row(1,{class:'Executive Administration'})])}});
 expect(result.items).toHaveLength(1);expect(result.items[0]).not.toHaveProperty('seniority');
 expect((await collectRooster({now,request:{json:async()=>page([row(1,{created_at:'2026-12-17 00:00:00'})])}})).items).toEqual([]);
});
it('counts empty, complete Rooster results as success',async()=>{
 const result=await collectRooster({now,request:{json:async()=>page([])}});
 const next=reconcileSources(emptyFeed(),{},{'rooster/technology':result},new Date(now).toISOString());
 expect(next.status.streams['rooster/technology'].outcome).toBe('success');expect(next.feed.jobs).toEqual([]);
});
it('includes the four reported roles using the source-displayed dates instead of old creation dates',async()=>{
 const rows=[
 row(101,{title:'API Security Engineer(BFSI)',created_at:'2026-12-08 15:26:02',updated_at:'2026-12-16 04:47:13'}),
 row(102,{title:'Machine Learning Software Engineer (Backend, ML/DL & Production Deployments)',created_at:'2026-12-07 16:11:40',updated_at:'2026-12-16 02:23:34'}),
 row(103,{title:'Agentic AI Engineer (LLM, Lang Graph, MCP & AI Harness Engineering)',created_at:'2026-12-07 16:18:55',updated_at:'2026-12-16 02:23:21'}),
 row(104,{title:'Full Stack Engineer (Event Streaming) - BFSI',created_at:'2026-12-08 15:23:07',updated_at:'2026-12-15 08:54:39'})];
 const result=await collectRooster({now,request:{json:async()=>page(rows)}});
 expect(result.items.map(item=>item.title)).toEqual(rows.map(item=>item.title));
 expect(result.items.map(item=>item.postedAt.slice(0,10))).toEqual(['2026-12-16','2026-12-16','2026-12-16','2026-12-15']);
 const next=reconcileSources(emptyFeed(),{},{'rooster/technology':result},new Date(now).toISOString());
 expect(next.feed.jobs).toHaveLength(4);expect(next.status.streams['rooster/technology'].outcome).toBe('success');
 await expect(collectRooster({now,request:{json:async()=>page([row(1,{updated_at:undefined})])}})).rejects.toMatchObject({code:'publication-date'});
});
it('persists cooldowns through refreshes, skips requests after restart, and clears expired cooldowns on success',async()=>{
 const directory=await mkdtemp(join(tmpdir(),'rooster-cooldown-'));const key='rooster/technology';
 const nextAllowedAt='2026-12-18T10:00:00.000Z';let calls=0;
 try{
 const success=await collectRooster({now,request:{json:async()=>page([row(1)])}});
 await refresh({directory,now:new Date(now).toISOString(),collect:async()=>({streams:{[key]:success}})});
 const blocked={json:async()=>{calls++;const e=new RoosterError('rate-limit');e.nextAllowedAt=nextAllowedAt;throw e;}};
 await refresh({directory,now:new Date(now+1000).toISOString(),collect:async({priorStatus})=>({streams:{[key]:await collectExpandedStream(key,{now:now+1000,priorStatus,request:blocked})}})});
 const persisted=await readSourceStatus(join(directory,'status.json'));
 expect(persisted.streams[key].nextAllowedAt).toBe(nextAllowedAt);validateStatus(persisted);
 const bad=structuredClone(persisted);bad.streams[key].nextAllowedAt='tomorrow';expect(()=>validateStatus(bad)).toThrow();
 const saved=JSON.parse(await readFile(join(directory,'jobs.json'),'utf8'));expect(saved.jobs).toHaveLength(1);
 await refresh({directory,now:new Date(now+2000).toISOString(),collect:async({priorStatus})=>({streams:{[key]:await collectExpandedStream(key,{now:now+2000,priorStatus,request:blocked})}})});
 expect(calls).toBe(1);expect((await readSourceStatus(join(directory,'status.json'))).streams[key].nextAllowedAt).toBe(nextAllowedAt);
 const resumed=await refresh({directory,now:nextAllowedAt,collect:async({priorStatus})=>({streams:{[key]:await collectExpandedStream(key,{now:Date.parse(nextAllowedAt),priorStatus,request:{json:async()=>page([])}})}})});
 expect(resumed.streams[key].outcome).toBe('success');expect(resumed.streams[key]).not.toHaveProperty('nextAllowedAt');
 }finally{await rm(directory,{recursive:true,force:true});}
});
it('diagnoses dates without exposing bodies or treating an offset as proof of publication',async()=>{
 const result=await probeRooster({request:{json:async()=>page([row(1,{created_at:'2026-12-16T06:00:00Z',description:'private body'})])}});
 expect(result).toMatchObject({reachable:true,timestampIncludesOffset:true,publicationDateConfigured:true,publicationDateBasis:'matched-source-display',listingDateField:'updated_at',publicationOffset:'+05:30'});expect(JSON.stringify(result)).not.toContain('private body');
 expect(await probeRooster({request:{json:async()=>{throw new Error('secret');}}})).toEqual({source:'rooster',reachable:false,code:'structure'});
});
it('rejects non-public addresses including IPv4 mapped IPv6, documentation and transition ranges',()=>{
 for(const ip of ['127.0.0.1','10.1.1.1','100.64.0.1','169.254.169.254','192.168.1.1','192.0.2.1','198.18.0.1','224.0.0.1','255.255.255.255','::','::1','::ffff:8.8.8.8','fc00::1','fe80::1','ff00::1','2001:db8::1','2002:0808:0808::1','3fff::1'])expect(publicAddress(ip),ip).toBe(false);
 for(const ip of ['8.8.8.8','1.1.1.1','2606:4700:4700::1111'])expect(publicAddress(ip),ip).toBe(true);
});
it('rejects unexpected targets, headers and bodies before opening a connection',()=>{
 for(const target of [ROOSTER_SEARCH+'?country=lk',ROOSTER_SEARCH+'#fragment',ROOSTER_SEARCH.replace('https:','http:'),ROOSTER_SEARCH.replace('.jobs/','.jobs:8443/'),ROOSTER_SEARCH.replace('api.','evil.')])expect(()=>roosterRequest(target,{body})).toThrow();
 for(const options of [{body,headers:{Cookie:'synthetic'}},{body,headers:{Authorization:'synthetic'}},{body,method:'GET'},{body:{...body,page:26}},{body:{...body,query:['personal']}},{body:{...body,filters:{country:'Sri Lanka',email:'private'}}}])expect(()=>roosterRequest(ROOSTER_SEARCH,options)).toThrow();
 expect(()=>approvedTarget(ROOSTER_SEARCH)).toThrow();expect(()=>listingIdentity('https://rooster.jobs:8443/jobs/1')).toThrow();
});
it('rejects malformed/deep JSON and oversized fields',()=>{
 for(const value of ['{invalid}', '['.repeat(33)+'0'+']'.repeat(33),JSON.stringify({title:'a'.repeat(200001)})])expect(()=>parseRoosterJson(value)).toThrow();
 expect(parseRoosterJson('{"title":"<script>alert(1)</script>"}').title).toBe('<script>alert(1)</script>');
});
function transport({status=201,headers={'content-type':'application/json'},chunks=['{}'],addresses=[{address:'8.8.8.8',family:4}],error=false,hang=false,...options}={}) {
 const seen={lookups:0,connections:0,waits:[]};
 const client=createRoosterTransport({wait:async ms=>{seen.waits.push(ms);},lookupImpl:async()=>{seen.lookups++;return addresses;},
 requestImpl:(opts,callback)=>{seen.connections++;seen.options=opts;const req=new EventEmitter();req.end=()=>queueMicrotask(()=>{
 if(hang)return;if(error){req.emit('error',new Error('certificate private detail'));return;}
 const res=Readable.from(chunks.map(v=>Buffer.from(v)));res.statusCode=status;res.headers=headers;callback(res);
 });return req;},...options});return {client,seen};
}
it('pins DNS lookup to an approved address, preserves TLS hostname, and uses fixed headers',async()=>{
 const {client,seen}=transport();expect(await client.json(ROOSTER_SEARCH,{body})).toEqual({});
 expect(seen.options).toMatchObject({hostname:'api.rooster.jobs',servername:'api.rooster.jobs',port:443,rejectUnauthorized:true,agent:false,method:'POST'});
 expect(seen.options.headers.Cookie).toBeUndefined();expect(seen.options.headers.Authorization).toBeUndefined();
 let pinned;seen.options.lookup('api.rooster.jobs',{all:true},(_,v)=>{pinned=v;});
 expect(pinned).toEqual([{address:'8.8.8.8',family:4}]);expect(seen.lookups).toBe(1);
 await client.json(ROOSTER_SEARCH,{body});expect(seen.waits.at(-1)).toBeGreaterThan(9000);
});
it('rejects mixed public/private DNS without connecting',async()=>{
 const {client,seen}=transport({addresses:[{address:'8.8.8.8',family:4},{address:'127.0.0.1',family:4}]});
 await expect(client.json(ROOSTER_SEARCH,{body})).rejects.toMatchObject({code:'dns'});expect(seen.connections).toBe(0);
});
it('honors persisted cooldown in a fresh transport and in read-only diagnostics',async()=>{
 const nextAllowedAt=new Date(Date.now()+172800000).toISOString();
 const {client,seen}=transport({nextAllowedAt});
 const diagnostic=await probeRooster({request:client});
 expect(diagnostic).toMatchObject({reachable:false,code:'rate-limit',nextAllowedAt});expect(seen.connections).toBe(0);expect(seen.lookups).toBe(0);
});
it.each([301,302,401,403,500])('stops on HTTP %i without redirecting or retrying',async status=>{
 const {client,seen}=transport({status});await expect(client.json(ROOSTER_SEARCH,{body})).rejects.toThrow();expect(seen.connections).toBe(1);
});
it('bounds bodies, enforces content type, and rejects compressed data',async()=>{
 for(const config of [{maxBytes:3,chunks:['1234']},{headers:{'content-type':'text/html'}},{headers:{'content-type':'application/json','content-encoding':'gzip'}},{chunks:['not json']},{error:true}]){
 const {client}=transport(config);await expect(client.json(ROOSTER_SEARCH,{body})).rejects.toThrow();}
});
it('includes DNS and stalled connections in the total request deadline',async()=>{
 for(const config of [{lookupImpl:()=>new Promise(()=>{})},{hang:true}]){
 const {client}=transport({...config,timeoutMs:10});await expect(client.json(ROOSTER_SEARCH,{body})).rejects.toMatchObject({code:'timeout'});}
});
it('stops on 429 and prevents a second request during Retry-After',async()=>{
 const {client,seen}=transport({status:429,headers:{'retry-after':'172800'}});
 await expect(client.json(ROOSTER_SEARCH,{body})).rejects.toMatchObject({code:'rate-limit'});
 await expect(client.json(ROOSTER_SEARCH,{body})).rejects.toMatchObject({code:'rate-limit'});expect(seen.connections).toBe(1);
});
