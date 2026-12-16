import { validateFeed, isoDate } from '../shared/feed.mjs';
import { validateRecord, validateMultiFeed, validateMultiStatus, validateLedger, makeJob, recordGroups } from '../shared/feed-v3.mjs';
import { STREAMS, PROVIDERS, recordKey, resolvedKey, cleanListing, groupsFor } from '../shared/sources.mjs';
import { postingDate, isRecentPosting } from '../shared/eligibility.mjs';

export function priorRecords(previous) {
  if (previous.schemaVersion === 3) return previous.jobs.flatMap(job => job.sourceRecords);
  return previous.jobs.map(job => ({ source: 'eight5', listingUrl: job.listingUrl, sourceCategories: (job.sourceCategories || ['software_engineering']).map(key => `eight5/${key}`), title: job.title, company: job.company, firstSeenAt: job.firstSeenAt, postedOn: postingDate(job.postedAt), ...Object.fromEntries(['postedAt','location','employmentType','seniority','applyUrl'].filter(key => job[key] != null).map(key => [key,job[key]])) }));
}
function normalize(item, key, firstSeenAt) {
  return { source: STREAMS[key].source, listingUrl: cleanListing(item.listingUrl), sourceCategories: [key], title: item.title, company: item.company || '', firstSeenAt, postedOn: postingDate(item.postedAt || item.postedOn), ...Object.fromEntries(['postedAt','location','employmentType','seniority','applyUrl'].filter(field => item[field] != null).map(field => [field,item[field]])) };
}
export function reconcileSources(previous, previousLedger, results, now, priorStatus = {}) {
  validateFeed(previous);
  const old = priorRecords(previous), byId = new Map(old.map(record => [recordKey(record),record]));
  const entries = {};
  if (previousLedger.schemaVersion === 3) {
    validateLedger(previousLedger);
    for (const [key,value] of Object.entries(previousLedger.entries)) if (isRecentPosting(value.postedOn,Date.parse(now))) entries[key] = value;
  } else for (const record of old) {
    if (!isRecentPosting(record.postedAt || record.postedOn,Date.parse(now))) continue;
    entries[recordKey(record)] = { firstSeenAt: previousLedger[record.listingUrl] || record.firstSeenAt, postedOn: record.postedOn };
  }
  const streams = {}, snapshots = {}, disqualified = new Set();
  for (const [key,config] of Object.entries(STREAMS)) {
    const result = results[key]; let success = result?.complete === true && result.outcome === 'success';
    let items = []; const removed = [], identities = new Map();
    if (success) try {
      for (const item of result.items) {
        if (!isRecentPosting(item.postedAt || item.postedOn,Date.parse(now)) || item.sriLankaEligible === false) continue;
        const id = recordKey(item);
        // A fresh, dated record can establish retention for an ID that existed only in the old ledger.
        const legacySeen = previousLedger.schemaVersion !== 3 ? previousLedger[item.listingUrl] : undefined;
        const verifiedLegacySeen = isoDate(legacySeen) && Date.parse(legacySeen) <= Date.parse(now) ? legacySeen : undefined;
        const record = normalize(item,key,entries[id]?.firstSeenAt || byId.get(id)?.firstSeenAt || verifiedLegacySeen || now);
        if (!recordGroups(record).length) continue;
        validateRecord(record,now);
        if (identities.has(id) && identities.get(id) !== JSON.stringify(record)) throw new Error('Conflicting source records');
        identities.set(id,JSON.stringify(record)); items.push(record);
      }
      for (const item of result.observations || []) {
        const record = normalize(item,key,now);
        if (!groupsFor(record).length || item.sriLankaEligible === false) removed.push(recordKey(record));
      }
    } catch { success = false; items = []; }
    if (success) for (const id of removed) disqualified.add(id);
    snapshots[key] = success ? items : old.filter(record => record.sourceCategories.includes(key)).map(record => ({...record,sourceCategories:[key]}));
    const priorTime = priorStatus.streams?.[key]?.lastSuccessfulRefreshAt || (config.source === 'eight5' ? priorStatus.categories?.[config.category]?.lastSuccessfulRefreshAt || (previous.schemaVersion < 3 ? previous.lastSuccessfulRefreshAt : null) : null);
    const pending=result?.outcome==='pending';
    const reasons={'security-challenge':'Source security challenge (HTTP 403). Live collection requires the source owner to allow automated access. Eligible previous results retained.','publication-date':'Publication date could not be verified for a relevant listing. Eligible previous results retained.','pagination':'Complete pagination could not be verified. Eligible previous results retained.','access':'Source request unavailable. Eligible previous results retained.'};
    const message = success ? 'Complete refresh.' : pending?'Awaiting expanded-source activation.':reasons[result?.reason] || 'Previous eligible results retained; expired records removed.';
    streams[key] = { outcome: success ? 'success' : pending?'pending':result?.outcome === 'failed' || !result ? 'failed' : 'partial', lastAttemptAt: now, lastSuccessfulRefreshAt: success ? now : priorTime, message };
    if(['rooster','xpressjobs','jobnest','workday'].includes(config.source)&&!success){
      const nextAllowedAt=result?.nextAllowedAt || priorStatus.streams?.[key]?.nextAllowedAt;
      if(isoDate(nextAllowedAt)&&Date.parse(nextAllowedAt)>Date.parse(now)){
        streams[key].nextAllowedAt=nextAllowedAt;
        streams[key].message=`Source rate limit: requests paused until ${nextAllowedAt}. Previous eligible results retained.`;
      }
    }
  }
  const records = new Map();
  for (const [key,items] of Object.entries(snapshots)) for (const record of items) {
    if (disqualified.has(recordKey(record)) || !isRecentPosting(record.postedAt || record.postedOn,Date.parse(now)) || !recordGroups(record).length) continue;
    const id = recordKey(record);
    // Fresh metadata overrides stale memberships of the same provider listing.
    const fresh = Object.entries(snapshots).filter(([stream]) => streams[stream].outcome === 'success').flatMap(([,list])=>list).find(value=>recordKey(value)===id);
    const selected = fresh ? {...fresh,sourceCategories:[key]} : record;
    const existing = records.get(id);
    if (existing) existing.sourceCategories = [...new Set([...existing.sourceCategories,key])].sort();
    else records.set(id,{...selected,sourceCategories:[key]});
    entries[id] = {firstSeenAt:selected.firstSeenAt,postedOn:selected.postedOn};
  }
  const grouped = new Map();
  for (const record of records.values()) {
    if (!recordGroups(record).length) continue;
    const id=resolvedKey(record,[...records.values()]); if (!grouped.has(id)) grouped.set(id,[]); grouped.get(id).push(record);
  }
  for (const [id, members] of grouped) {
    const firstSeenAt=[...members.map(record=>record.firstSeenAt),...previous.jobs.filter(job=>job.id===id).map(job=>job.firstSeenAt)].sort((a,b)=>Date.parse(a)-Date.parse(b))[0];
    for (const record of members) { record.firstSeenAt=firstSeenAt; entries[recordKey(record)]={firstSeenAt,postedOn:record.postedOn}; }
  }
  const attempted=Object.values(streams).filter(value=>value.outcome!=='pending');
  const successful = attempted.filter(value=>value.outcome==='success').length;
  const outcome = successful === attempted.length && successful ? 'success' : successful ? 'partial' : 'failed';
  const feed = { schemaVersion:3,source:'multiple',updatedAt:now,lastSuccessfulRefreshAt:outcome==='success'?now:previous.lastSuccessfulRefreshAt,jobs:[...grouped.values()].map(makeJob).sort((a,b)=>b.postedOn.localeCompare(a.postedOn)||(b.postedAt?Date.parse(b.postedAt):0)-(a.postedAt?Date.parse(a.postedAt):0)||a.id.localeCompare(b.id)) };
  const status = {schemaVersion:3,source:'multiple',lastAttemptAt:now,outcome,message:outcome==='success'?'All active sources refreshed.':successful?'Some sources refreshed. Previous eligible results retained for others.':'Sources unavailable. Previous eligible results retained; expired data removed.',streams,providers:Object.fromEntries(Object.entries(PROVIDERS).map(([key,value])=>[key,{active:value.active,...(!value.active?{message:value.reason}:{})}]))};
  const ledger = {schemaVersion:3,entries};
  validateMultiFeed(feed); validateMultiStatus(status); validateLedger(ledger);
  return {feed,ledger,status};
}
