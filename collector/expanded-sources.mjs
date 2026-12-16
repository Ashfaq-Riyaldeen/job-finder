import { BOARDS } from '../shared/boards.mjs';
import { PROVIDERS, STREAMS } from '../shared/sources.mjs';
import { collectAts } from './ats.mjs';
import { collectIkman,collectHotjobs,collectJobeka,collectDreamjobs,collectGovernmentJobs } from './job-boards.mjs';
import { createExpandedTransport, incomplete } from './expanded-common.mjs';
import { collectRooster, probeRooster } from './rooster.mjs';
import { createRoosterTransport } from './rooster-transport.mjs';
export const EXPANDED_KEYS=Object.keys(STREAMS).filter(key=>STREAMS[key].expanded);
const collectors={rooster:collectRooster,ikman:collectIkman,hotjobs:collectHotjobs,jobeka:collectJobeka,dreamjobs:collectDreamjobs,governmentjobs:collectGovernmentJobs};
export async function runPool(tasks,concurrency=4){
 const results=new Array(tasks.length);let index=0;
 await Promise.all(Array.from({length:Math.min(concurrency,tasks.length)},async()=>{
  while(index<tasks.length){const i=index++;try{results[i]=await tasks[i]();}catch(error){results[i]=incomplete(error);}}
 }));return results;
}
export async function collectExpandedStream(key,{now=Date.now(),deadline=Date.now()+55*60000,request,priorStatus={}}={}){
 const config=STREAMS[key];if(!config?.expanded)throw new Error('Unconfigured source');
 const nextAllowedAt=priorStatus.streams?.[key]?.nextAllowedAt;
 if(config.source==='rooster'&&Date.parse(nextAllowedAt)>now)return{outcome:'partial',complete:false,items:[],reason:'rate-limit',nextAllowedAt,requests:0};
 request ??= config.source==='rooster' ? createRoosterTransport({nextAllowedAt}) : createExpandedTransport({deadline});
 try{const result=collectors[config.source]?await collectors[config.source]({request,now}):await collectAts(BOARDS.find(b=>b.source===config.source&&b.id===config.category),{request,now});return{...result,...request.stats?.()};}catch(error){return{...incomplete(error),...(error.nextAllowedAt?{nextAllowedAt:error.nextAllowedAt}:{}),diagnostic:/^[a-z0-9-]{1,40}$/.test(error.code||'')?error.code:'structure',...request.stats?.()};}
}
export async function collectExpanded({enabled=process.env.EXPANDED_SOURCES_ENABLED==='true',keys=EXPANDED_KEYS,diagnostic=()=>{},now=Date.now(),priorStatus={}}={}){
 const deadline=Date.now()+55*60000;
 const results=await runPool(keys.map(key=>async()=>{const result=enabled?await collectExpandedStream(key,{now,deadline,priorStatus}):{outcome:'pending',complete:false,items:[]};diagnostic({source:key,outcome:result.outcome,jobs:result.items.length,requests:result.requests,elapsedMs:result.elapsedMs,code:result.diagnostic,...(result.reason?{reason:result.reason}:{}),...(result.nextAllowedAt?{nextAllowedAt:result.nextAllowedAt}:{})});return result;}));
 return Object.fromEntries(keys.map((key,index)=>[key,results[index]]));
}
// Read-only checks for all entries which cannot currently supply verified jobs.
export async function probePending({diagnostic=()=>{}}={}){
 const tasks=Object.entries(PROVIDERS).filter(([key,value])=>!value.active&&key!=='ashby');
 const results=await runPool(tasks.map(([source,provider])=>async()=>{
  const request=createExpandedTransport({maxRequests:10});
  let result;
  try{
   if(source==='workday'){
    const boards=[];for(const board of BOARDS.filter(b=>b.source==='workday')){try{await request.json(`https://${board.id}.${board.cluster}.myworkdayjobs.com/wday/cxs/${board.id}/${board.site}/jobs`,{body:{appliedFacets:{},limit:1,offset:0,searchText:''}});boards.push({board:board.id,reachable:true});}catch(error){boards.push({board:board.id,reachable:false,code:error.code});}}
    result={source,boards};
   }else if(source==='xpressjobs'){
    const rows=await request.json('https://xpress.jobs/api/jobs/searchJobs?page=1&pageSize=1&keyword=&locations=&sectors=&jobTypes=&careerLevels=&sortBy=SortedCreateDate%20DESC&byCVLess=false&byWalkIn=false');
    result={source,reachable:Array.isArray(rows),publicationDateVerified:false};
   }else if(source==='rooster'){
    result=await probeRooster();
   }else{const html=await request(provider.url);result={source,reachable:true,...(source==='careers360'?{comingSoon:/Coming Soon/i.test(html)}:{})};}
  }catch(error){result={source,reachable:false,code:error.code||'access'};}diagnostic(result);return result;
 }));return results;
}
