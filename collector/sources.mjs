import { collectAllEight5 } from './eight5.mjs';
import { collectItpro } from './itpro.mjs';
import { collectTopjobs } from './topjobs.mjs';
import { SOURCE_GROUPS } from '../shared/categories.mjs';
import { ITPRO_CATEGORIES } from '../shared/sources.mjs';
import { EXPANDED_KEYS,collectExpandedStream,runPool } from './expanded-sources.mjs';

export async function collectSources({priorStatus={}}={}) {
 const failed=()=>({outcome:'failed',complete:false,items:[]}),deadline=Date.now()+55*60000;
 const tasks=[
  async()=>{try{const data=await collectAllEight5();return Object.fromEntries(Object.entries(data.categories).map(([key,value])=>[`eight5/${key}`,value]));}catch{return Object.fromEntries(Object.keys(SOURCE_GROUPS).map(key=>[`eight5/${key}`,failed()]));}},
  async()=>{try{return await collectItpro({diagnostic:event=>console.log(`ITPro ${JSON.stringify(event)}`)});}catch{return Object.fromEntries(ITPRO_CATEGORIES.map(key=>[`itpro/${key}`,failed()]));}},
  async()=>{try{return await collectTopjobs();}catch{return{'topjobs/software':failed()};}},
  ...EXPANDED_KEYS.map(key=>async()=>{const result=process.env.EXPANDED_SOURCES_ENABLED==='true'?await collectExpandedStream(key,{deadline,priorStatus}):{outcome:'pending',complete:false,items:[]};console.log(`Source ${JSON.stringify({source:key,outcome:result.outcome,jobs:result.items.length,reason:result.reason})}`);return{[key]:result};}),
 ];
 return{streams:Object.assign({},...await runPool(tasks,4))};
}
