import { validateFeed, canonicalListing } from '../shared/feed.mjs';
import { SOURCE_GROUPS, categoryLevels } from '../shared/categories.mjs';
import { isRecentPosting } from '../shared/eligibility.mjs';
export function reconcileGroups(previous, ledger, results, now, priorStatus = {}) {
 validateFeed(previous);
 const categories={}; const snapshots={}; const nextLedger={...ledger};
 for(const source of Object.keys(SOURCE_GROUPS)) {
  const result=results[source]; const success=result?.complete===true&&result?.outcome==='success';
  const old=previous.jobs.filter(job=>(job.sourceCategories||['software_engineering']).includes(source));
  snapshots[source]=success?result.items:old;
  categories[source]={outcome:success?'success':result?'partial':'not-attempted',lastAttemptAt:now,lastSuccessfulRefreshAt:success?now:priorStatus.categories?.[source]?.lastSuccessfulRefreshAt||(source==='software_engineering'&&previous.schemaVersion===1?previous.lastSuccessfulRefreshAt:null),message:success?'Complete refresh.':'Previous eligible results retained.'};
 }
 const succeeded=Object.values(categories).filter(c=>c.outcome==='success').length;
 if(!succeeded)return {feed:previous,ledger,writeFeed:false,status:{schemaVersion:2,source:'eight5',lastAttemptAt:now,outcome:'failed',message:'No category completed. The last good feed is preserved.',categories}};
 const fresh=new Map();
 for(const source of Object.keys(SOURCE_GROUPS))if(categories[source].outcome==='success')for(const item of results[source].observations||[]) {
  if(!Object.values(SOURCE_GROUPS).some(group=>categoryLevels(item.title,item.employmentType||'',group,item.seniority||'').length))fresh.set(canonicalListing(item.listingUrl),item);
 }
 for(const source of Object.keys(SOURCE_GROUPS))if(categories[source].outcome==='success')for(const item of snapshots[source])fresh.set(canonicalListing(item.listingUrl),item);
 const jobs=new Map();
 for(const source of Object.keys(SOURCE_GROUPS))for(const retained of snapshots[source]) {
  const id=canonicalListing(retained.listingUrl);const item=fresh.get(id)||retained;const group=SOURCE_GROUPS[source];
  const levels=categoryLevels(item.title,item.employmentType||'',group,item.seniority||'');
  if(!levels.length||!isRecentPosting(item.postedAt,Date.parse(now)))continue;
  const firstSeenAt=nextLedger[id]||previous.jobs.find(j=>j.id===id)?.firstSeenAt||now;nextLedger[id]=firstSeenAt;
  if(!jobs.has(id)) {
   const job={id,title:item.title,company:item.company||'',listingUrl:id,firstSeenAt,levels:[],groups:[],sourceCategories:[]};
   for(const key of ['location','employmentType','postedAt','applyUrl','seniority'])if(item[key]!=null)job[key]=item[key];
   jobs.set(id,job);
  }
  const job=jobs.get(id);job.levels=[...new Set([...job.levels,...levels])];job.groups=[...new Set([...job.groups,group])];job.sourceCategories.push(source);
 }
 const complete=succeeded===Object.keys(SOURCE_GROUPS).length;
 const feed={schemaVersion:2,source:'eight5',updatedAt:now,lastSuccessfulRefreshAt:complete?now:previous.schemaVersion===2?previous.lastSuccessfulRefreshAt:null,jobs:[...jobs.values()].sort((a,b)=>Date.parse(b.postedAt)-Date.parse(a.postedAt)||a.id.localeCompare(b.id))};
 validateFeed(feed);
 return {feed,ledger:nextLedger,writeFeed:true,status:{schemaVersion:2,source:'eight5',lastAttemptAt:now,outcome:complete?'success':'partial',message:complete?'All categories refreshed.':'Some categories refreshed; previous eligible results retained for others.',categories}};
}
