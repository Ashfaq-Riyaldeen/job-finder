import { BOARDS } from '../shared/boards.mjs';
import { PROVIDERS, STREAMS } from '../shared/sources.mjs';
import { collectAts } from './ats.mjs';
import { collectIkman,collectHotjobs,collectJobeka,collectDreamjobs,collectGovernmentJobs } from './job-boards.mjs';
import { createExpandedTransport, incomplete } from './expanded-common.mjs';
import { collectRooster, probeRooster } from './rooster.mjs';
import { createRoosterTransport } from './rooster-transport.mjs';
import { collectXpress, collectJobnest, collectWorkday, createNewTransport } from './new-sources.mjs';
export const EXPANDED_KEYS=Object.keys(STREAMS).filter(key=>STREAMS[key].expanded);
const collectors={xpressjobs:collectXpress,jobnest:collectJobnest,rooster:collectRooster,ikman:collectIkman,hotjobs:collectHotjobs,jobeka:collectJobeka,dreamjobs:collectDreamjobs,governmentjobs:collectGovernmentJobs};
export async function runPool(tasks,concurrency=4){
 const results=new Array(tasks.length);let index=0;
 await Promise.all(Array.from({length:Math.min(concurrency,tasks.length)},async()=>{
  while(index<tasks.length){const i=index++;try{results[i]=await tasks[i]();}catch(error){results[i]=incomplete(error);}}
 }));return results;
}
export async function collectExpandedStream(key,{now=Date.now(),deadline=Date.now()+55*60000,request,priorStatus={}}={}){
 const config=STREAMS[key];if(!config?.expanded)throw new Error('Unconfigured source');
 const nextAllowedAt=priorStatus.streams?.[key]?.nextAllowedAt;
 if(['rooster','xpressjobs','jobnest','workday'].includes(config.source)&&Date.parse(nextAllowedAt)>now)return{outcome:'partial',complete:false,items:[],reason:'rate-limit',nextAllowedAt,requests:0};
 request ??= config.source==='rooster' ? createRoosterTransport({nextAllowedAt}) : ['xpressjobs','jobnest','workday'].includes(config.source)?createNewTransport(config.source==='workday'?key:config.source,{nextAllowedAt}):createExpandedTransport({deadline});
 try{const result=collectors[config.source]?await collectors[config.source]({request,now}):await (config.source==='workday'?collectWorkday:collectAts)(BOARDS.find(b=>b.source===config.source&&b.id===config.category),{request,now});return{...result,...request.stats?.()};}catch(error){return{...incomplete(error),...(error.nextAllowedAt?{nextAllowedAt:error.nextAllowedAt}:{}),diagnostic:/^[a-z0-9-]{1,40}$/.test(error.code||'')?error.code:'structure',...request.stats?.()};}
}
export async function collectExpanded({enabled=process.env.EXPANDED_SOURCES_ENABLED==='true',keys=EXPANDED_KEYS,diagnostic=()=>{},now=Date.now(),priorStatus={}}={}){
 const deadline=Date.now()+55*60000;
 const results=await runPool(keys.map(key=>async()=>{const result=enabled?await collectExpandedStream(key,{now,deadline,priorStatus}):{outcome:'pending',complete:false,items:[]};diagnostic({source:key,outcome:result.outcome,jobs:result.items.length,requests:result.requests,elapsedMs:result.elapsedMs,code:result.diagnostic,...(result.reason?{reason:result.reason}:{}),...(result.nextAllowedAt?{nextAllowedAt:result.nextAllowedAt}:{})});return result;}));
 return Object.fromEntries(keys.map((key,index)=>[key,results[index]]));
}
// Blocked candidates are deliberately not retried by broad pending probes.
export async function probePending({diagnostic=()=>{}}={}){const results=BOARDS.filter(b=>b.enabled===false).map(b=>({source:`${b.source}/${b.id}`,disabled:true,code:'security-challenge'}));results.forEach(diagnostic);return results;}
