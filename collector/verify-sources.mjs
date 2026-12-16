import { collectExpanded,probePending,EXPANDED_KEYS } from './expanded-sources.mjs';
import { emptyFeed } from '../shared/feed.mjs';
import { reconcileSources } from './multi-pipeline.mjs';
import { readSourceStatus, statusArgument } from './source-status.mjs';
const args=process.argv.slice(2),index=args.indexOf('--only');
const priorStatus=await readSourceStatus(statusArgument(args));
if(args.includes('--pending'))await probePending({diagnostic:value=>console.log(JSON.stringify(value))});
else{
 const keys=index>=0?args[index+1].split(','):EXPANDED_KEYS;
 if(keys.some(key=>!EXPANDED_KEYS.includes(key)))throw new Error('Unknown source');
 const streams=await collectExpanded({enabled:true,keys,priorStatus,diagnostic:value=>console.log(JSON.stringify(value))});
 const next=reconcileSources(emptyFeed(),{},streams,new Date().toISOString());
 const results=keys.map(key=>({source:key,outcome:next.status.streams[key].outcome,jobs:streams[key].items.length,reason:streams[key].reason}));
 console.log(JSON.stringify({verifiedAt:next.status.lastAttemptAt,results,uniqueJobs:next.feed.jobs.length}));
 if(results.some(value=>value.outcome!=='success'))process.exitCode=1;
}
