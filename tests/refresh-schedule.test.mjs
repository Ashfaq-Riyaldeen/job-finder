import {it,expect,vi,afterEach} from 'vitest';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {targetForSchedule,validateRefreshRun,refreshTiming,latestDueTarget} from '../shared/refresh-schedule.mjs';
import {prepareRefresh,refreshRunName} from '../collector/prepare-refresh.mjs';
import {dispatchRefresh} from '../server/dispatch-refresh.mjs';
import {githubRequest} from '../server/github.mjs';
import {GET} from '../api/feed-revision.ts';
import {POST} from '../api/dispatch-refresh.ts';
import {refresh} from '../collector/refresh.mjs';
import {emptyFeed,validateStatus} from '../shared/feed.mjs';
import {STREAMS} from '../shared/sources.mjs';

const now=Date.parse('2026-12-20T02:50:00.000Z'),targetAt='2026-12-20T03:30:00.000Z';
const metadata={name:'refresh-morning',namespace:'default',source:'static',executionId:'schx_test',scheduledAt:new Date('2026-12-20T02:45:00.000Z')};
const json=data=>Response.json(data);
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
it('maps buffered schedules to the correct Sri Lankan target, including a year boundary',()=>{
 expect(targetForSchedule(metadata.name,metadata.scheduledAt,now)).toBe(targetAt);
 expect(targetForSchedule('refresh-afternoon','2026-12-20T09:45:00.000Z',Date.parse('2026-12-20T09:59:00Z'))).toBe('2026-12-20T10:30:00.000Z');
 expect(latestDueTarget(Date.parse('2027-01-01T00:00:00Z'))).toBe('2026-12-31T10:30:00.000Z');
 for(const [name,date] of [['unknown',metadata.scheduledAt],['refresh-morning','2026-12-19T02:45:00.000Z'],['refresh-afternoon',metadata.scheduledAt]])expect(()=>targetForSchedule(name,date,now)).toThrow();
});
it('counts early publication for its intended target and distinguishes late and partial updates',()=>{
 const status={outcome:'success',lastAttemptAt:'2026-12-20T03:15:00.000Z',refreshRun:{trigger:'vercel',targetAt,executionId:'schx_test',startedAt:'2026-12-20T02:50:00.000Z',completedAt:'2026-12-20T03:15:00.000Z',runId:'42'}};
 expect(()=>validateRefreshRun(status.refreshRun,status.lastAttemptAt)).not.toThrow();
 expect(refreshTiming(status,Date.parse(targetAt))).toMatchObject({overdue:false,message:''});
 expect(refreshTiming({...status,lastAttemptAt:'2026-12-20T03:35:00.000Z'},Date.parse('2026-12-20T03:40:00Z')).message).toContain('after its target');
 expect(refreshTiming({...status,outcome:'partial'},Date.parse(targetAt)).message).toContain('unavailable sources');
 expect(refreshTiming(status,Date.parse('2026-12-20T10:30:00Z')).overdue).toBe(true);
 expect(()=>validateRefreshRun({...status.refreshRun,targetAt:'2026-12-20T04:00:00.000Z'},status.lastAttemptAt)).toThrow();
});
it('deduplicates published and previously admitted slots while permitting explicit manual recovery',()=>{
 const input={targetAt,executionId:'schx_test',runId:'100',now};
 expect(prepareRefresh(input).collect).toBe(true);
 expect(prepareRefresh({...input,priorStatus:{refreshRun:{targetAt}}}).collect).toBe(false);
 expect(prepareRefresh({...input,earlierRuns:[{id:99,display_title:refreshRunName(targetAt),conclusion:'failure'}]}).collect).toBe(false);
 expect(prepareRefresh({...input,executionId:'',priorStatus:{refreshRun:{targetAt}}})).toMatchObject({collect:true,trigger:'manual'});
 for(const extra of [{targetAt:'tomorrow'},{executionId:'../../secret'},{targetAt:'2026-12-19T03:30:00.000Z'}])expect(()=>prepareRefresh({...input,...extra})).toThrow();
});
it('dispatches only main refresh with validated metadata and accepts current API run acknowledgements',async()=>{
 const requests=[];
 const result=await dispatchRefresh(metadata,{now,env:{VERCEL_ENV:'production',GITHUB_REFRESH_TOKEN:'synthetic'},fetchImpl:async(url,options)=>{requests.push({url,options});return json({workflow_run_id:42});}});
 expect(result).toEqual({targetAt,runId:'42'});
 expect(requests[0].url).toBe('https://api.github.com/repos/Ashfaq-Riyaldeen/job-finder/actions/workflows/refresh.yml/dispatches');
 expect(JSON.parse(requests[0].options.body)).toEqual({ref:'main',inputs:{target_at:targetAt,execution_id:'schx_test'}});
 expect(requests[0].options.redirect).toBe('error');
 await expect(dispatchRefresh(metadata,{now,env:{VERCEL_ENV:'production',GITHUB_REFRESH_TOKEN:'synthetic'},fetchImpl:async()=>new Response(null,{status:204})})).resolves.toEqual({targetAt});
 await expect(dispatchRefresh(metadata,{now,env:{VERCEL_ENV:'production',GITHUB_REFRESH_TOKEN:'synthetic'},fetchImpl:async()=>json(null)})).rejects.toThrow();
 await expect(dispatchRefresh(metadata,{now,env:{VERCEL_ENV:'preview',GITHUB_REFRESH_TOKEN:'synthetic'},fetchImpl:vi.fn()})).rejects.toThrow();
 await expect(dispatchRefresh({...metadata,namespace:'other'},{now,env:{VERCEL_ENV:'production',GITHUB_REFRESH_TOKEN:'synthetic'}})).rejects.toThrow();
 await expect(dispatchRefresh(metadata,{now,env:{VERCEL_ENV:'production'},fetchImpl:vi.fn()})).rejects.toThrow();
});
it('returns generic errors for credential, rate-limit, redirect and schema failures',async()=>{
 for(const status of [401,403,429,500])await expect(githubRequest('/git/ref/heads/job-data',{token:'synthetic',fetchImpl:async()=>new Response('private internal body',{status,headers:{'Retry-After':'120'}})})).rejects.toThrow('Refresh service unavailable');
 await expect(githubRequest('/unapproved',{token:'synthetic',fetchImpl:vi.fn()})).rejects.toThrow();
 await expect(githubRequest('/git/ref/heads/job-data',{token:'synthetic',fetchImpl:async()=>new Response('bad json',{headers:{'Content-Type':'application/json'}})})).rejects.toThrow();
 const response=await POST(new Request('https://test/api/dispatch-refresh',{method:'POST'}));expect(response.status).toBe(400);
});
it('exposes only the validated SHA and cache headers from the revision reader',async()=>{
 vi.stubEnv('GITHUB_REFRESH_TOKEN','synthetic-secret');
 vi.stubGlobal('fetch',vi.fn(async()=>json({object:{sha:'a'.repeat(40),type:'commit'},secret:'not-returned'})));
 const response=await GET();expect(await response.json()).toEqual({object:{sha:'a'.repeat(40)}});
 expect(response.headers.get('Vercel-CDN-Cache-Control')).toContain('s-maxage=60');
 vi.stubGlobal('fetch',vi.fn(async()=>new Response('private',{status:429,headers:{'Retry-After':'120'}})));
 const failed=await GET();expect(failed.status).toBe(429);expect(failed.headers.get('Retry-After')).toBe('120');expect(await failed.text()).not.toContain('synthetic-secret');
});
it('writes validated optional refresh metadata while keeping older status readable',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'refresh-target-'));
 try{
  await writeFile(join(dir,'jobs.json'),JSON.stringify(emptyFeed()));
  const run={trigger:'vercel',targetAt,executionId:'schx_test',startedAt:new Date(now).toISOString(),runId:'42'};
  const status=await refresh({directory:dir,now:'2026-12-20T03:15:00.000Z',refreshRun:run,collect:async()=>({streams:Object.fromEntries(Object.keys(STREAMS).map(key=>[key,{outcome:'success',complete:true,items:[]}]))})});
  expect(status.refreshRun).toMatchObject({...run,completedAt:'2026-12-20T03:15:00.000Z'});
  const saved=JSON.parse(await readFile(join(dir,'status.json'),'utf8'));expect(()=>validateStatus(saved)).not.toThrow();delete saved.refreshRun;expect(()=>validateStatus(saved)).not.toThrow();
 }finally{await rm(dir,{recursive:true,force:true});}
});
