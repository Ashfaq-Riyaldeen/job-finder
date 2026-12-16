import { BOARDS } from '../shared/boards.mjs';
import { collectXpress, collectJobnest, collectWorkday, createNewTransport } from './new-sources.mjs';
import { readSourceStatus, statusArgument } from './source-status.mjs';
const args=process.argv.slice(2),priorStatus=await readSourceStatus(statusArgument(args));
const index=args.indexOf('--only'),keys=index>=0?args[index+1].split(','):['xpressjobs','jobnest','workday/sysco'];
await Promise.all(keys.map(async key=>{
 if(!['xpressjobs','jobnest','workday/sysco','workday/lseg'].includes(key))throw new Error('Unknown candidate');
 if(key==='workday/lseg'&&!args.includes('--allow-lseg-check')){console.log(JSON.stringify({source:key,outcome:'disabled',reason:'security-challenge'}));return;}
 const stream=key.includes('/')?key:key+'/technology';
 const request=createNewTransport(key,{nextAllowedAt:priorStatus.streams?.[stream]?.nextAllowedAt});
 try{const result=key==='xpressjobs'?await collectXpress({request}):key==='jobnest'?await collectJobnest({request}):await collectWorkday(BOARDS.find(b=>`workday/${b.id}`===key),{request});
 console.log(JSON.stringify({source:key,outcome:result.outcome,jobs:result.items.length,...request.stats()}));
 }catch(error){console.log(JSON.stringify({source:key,outcome:'incomplete',code:error.code||'structure',...(error.nextAllowedAt?{nextAllowedAt:error.nextAllowedAt}:{}),...request.stats()}));process.exitCode=1;}
}));
