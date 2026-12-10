import assert from 'node:assert/strict';
import { collectItpro } from './itpro.mjs';
import { createItproMcpClient } from './itpro-mcp.mjs';
import { reconcileSources } from './multi-pipeline.mjs';
import { emptyFeed } from '../shared/feed.mjs';

// Read-only verification: no filesystem writes, Git writes, accounts or application submissions.
if (process.argv.includes('--connectivity')) {
  const client=createItproMcpClient();
  const data=await client.callTool('search_jobs',{query:'engineer',page:1,per_page:20});
  assert(Array.isArray(data.jobs)); assert.equal(data.page,1); assert.equal(typeof data.has_more,'boolean');
  console.log(JSON.stringify({officialMcpReachable:true,returnedPageSize:data.per_page,...client.stats()}));
} else {
  const streams=await collectItpro({diagnostic:event=>console.log(JSON.stringify(event))});
  const now=new Date().toISOString(), result=reconcileSources(emptyFeed(),{},streams,now);
  const status=Object.fromEntries(Object.keys(streams).map(key=>[key,{outcome:result.status.streams[key].outcome,jobs:streams[key].items.length}]));
  console.log(JSON.stringify({verifiedAt:now,streams:status,uniqueItproJobs:result.feed.jobs.length}));
  assert(Object.values(status).every(value=>value.outcome==='success'),'Every ITPro stream must complete');
}
