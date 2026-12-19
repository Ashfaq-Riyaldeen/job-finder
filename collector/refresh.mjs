import { reconcileGroups } from './grouped-pipeline.mjs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SOURCE_UNAVAILABLE_REASON } from './eight5.mjs';
import { reconcile } from './pipeline.mjs';
import { emptyFeed, validateStatus } from '../shared/feed.mjs';
import { validateRefreshRun } from '../shared/refresh-schedule.mjs';
import { collectSources } from './sources.mjs';
import { reconcileSources } from './multi-pipeline.mjs';

async function readJson(file, initial) {
  try { return JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return initial; throw error; }
}
const encode = value => JSON.stringify(value, null, 2) + '\n';
export async function refresh({ directory, collect = collectSources, now, refreshRun }) {
  await mkdir(directory, { recursive: true });
  const file = name => resolve(directory, name);
  const saveStatus = async status => {
    if (refreshRun) {
      status.refreshRun = {...refreshRun, completedAt:status.lastAttemptAt};
      validateRefreshRun(status.refreshRun,status.lastAttemptAt);
    }
    validateStatus(status);
    await writeFile(file('status.json'),encode(status));
    return status;
  };
  let outcome = 'failed';
  let message = 'Refresh failed. The last good feed has been preserved.';
  try {
    const previous = await readJson(file('jobs.json'), emptyFeed());
    const ledger = await readJson(file('seen.json'), {});
    const priorStatus = await readJson(file('status.json'), {});
    let result;
    try { result = await collect({priorStatus}); } catch { if(previous.schemaVersion===3 || collect===collectSources) result = { streams: {} }; else throw new Error('Collection failed'); }
    now ??= new Date().toISOString();
    if(result?.streams || previous.schemaVersion===3){
      const next=reconcileSources(previous,ledger,result?.streams || {},now,priorStatus);
      await writeFile(file('jobs.json'),encode(next.feed));
      await writeFile(file('seen.json'),encode(next.ledger));
      return await saveStatus(next.status);
    } else if(result?.categories){
      const next=reconcileGroups(previous,ledger,result.categories,now,priorStatus);
      if(next.writeFeed){await writeFile(file('jobs.json'),encode(next.feed));await writeFile(file('seen.json'),encode(next.ledger));}
      return await saveStatus(next.status);
    } else if (result?.outcome === 'source-unavailable') {
      outcome = 'source-unavailable'; message = SOURCE_UNAVAILABLE_REASON;
      // Initial empty data is a real unavailable state, never a fixture.
      try { await readFile(file('jobs.json')); } catch (error) { if (error.code !== 'ENOENT') throw error; await writeFile(file('jobs.json'), encode(emptyFeed())); }
      try { await readFile(file('seen.json')); } catch (error) { if (error.code !== 'ENOENT') throw error; await writeFile(file('seen.json'), '{}\n'); }
    } else if (result?.complete !== true) {
      outcome = 'partial'; message = 'Refresh was incomplete. The last good feed has been preserved.';
    } else {
      const next = reconcile(previous, ledger, result, now);
      await writeFile(file('jobs.json'), encode(next.feed));
      await writeFile(file('seen.json'), encode(next.ledger));
      outcome = 'success'; message = 'Complete source refresh published.';
    }
  } catch { /* Never publish source response bodies, credentials, or contact data in errors. */ }
  const status = { schemaVersion: 1, source: 'eight5', lastAttemptAt: now || new Date().toISOString(), outcome, message };
  return saveStatus(status);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const directory = resolve(process.argv[2] || '.cache/job-data');
  const refreshRun = process.env.REFRESH_RUN_METADATA ? JSON.parse(process.env.REFRESH_RUN_METADATA) : undefined;
  const status = await refresh({ directory, refreshRun });
  console.log(`${status.outcome}: ${status.message}`);
  if (['failed', 'partial'].includes(status.outcome)) process.exitCode = 1;
}
