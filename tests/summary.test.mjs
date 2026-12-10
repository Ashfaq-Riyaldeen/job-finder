import { it, expect } from 'vitest';
import { formatRefreshSummary } from '../collector/summary.mjs';
import { reconcileSources } from '../collector/multi-pipeline.mjs';
import { emptyFeed } from '../shared/feed.mjs';
import { STREAMS } from '../shared/sources.mjs';

const first='2026-12-10T12:00:00Z',later='2026-12-10T13:00:00Z';
const all=()=>Object.fromEntries(Object.keys(STREAMS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));
it('summarizes every source with its successful refresh timestamp',()=>{
 const result=reconcileSources(emptyFeed(),{},all(),first);
 const summary=formatRefreshSummary(result.status);
 expect(summary).toContain('Outcome: success');
 for(const key of Object.keys(STREAMS))expect(summary).toContain(`| ${key} | success | ${first} |`);
});
it('identifies the partial category and preserves its previous success time',()=>{
 const initial=reconcileSources(emptyFeed(),{},all(),first),results=all();
 results['eight5/cloud']={outcome:'partial',complete:false,items:[]};
 const next=reconcileSources(initial.feed,initial.ledger,results,later,initial.status);
 const summary=formatRefreshSummary(next.status);
 expect(summary).toContain('Outcome: partial');
 expect(summary).toContain(`Last attempt: ${later}`);
 expect(summary).toContain(`| eight5/cloud | partial | ${first} |`);
 expect(summary).toContain(`| itpro/devops-cloud | success | ${later} |`);
});
it('shows never-refreshed sources explicitly and rejects invalid status data',()=>{
 const result=reconcileSources(emptyFeed(),{},{},first);
 expect(formatRefreshSummary(result.status)).toContain('| eight5/cloud | failed | Never |');
 expect(()=>formatRefreshSummary({outcome:'success'})).toThrow();
});
