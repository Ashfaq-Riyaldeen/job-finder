import { appendFile, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { githubRequest } from '../server/github.mjs';
import { validTarget, REFRESH_LEAD_MS } from '../shared/refresh-schedule.mjs';

export const refreshRunName = target => `Refresh target ${target}`;
export function prepareRefresh({targetAt='', executionId='', runId, priorStatus={}, earlierRuns=[], now=Date.now()}) {
  if (!/^\d{1,20}$/.test(runId || '') || (executionId && !/^[A-Za-z0-9_-]{1,120}$/.test(executionId))) throw new Error('Invalid refresh input');
  if (executionId && !targetAt) throw new Error('Missing refresh target');
  if (targetAt && (!validTarget(targetAt) || Date.parse(targetAt) > now + REFRESH_LEAD_MS || Date.parse(targetAt) < now - 2*3600000)) throw new Error('Invalid refresh target');
  const automated = !!executionId;
  const duplicate = automated && (priorStatus.refreshRun?.targetAt === targetAt || earlierRuns.some(run => Number(run.id)<Number(runId) && run.display_title===refreshRunName(targetAt)));
  return {collect:!duplicate, trigger:automated?'vercel':'manual', startedAt:new Date(now).toISOString(), runId,
    ...(targetAt ? {targetAt} : {}), ...(executionId ? {executionId} : {})};
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Refresh requires main Actions workflow');
  const { REFRESH_TARGET_AT:targetAt='', REFRESH_EXECUTION_ID:executionId='', GITHUB_RUN_ID:runId } = process.env;
  const priorStatus = JSON.parse(await readFile(resolve(process.argv[2],'status.json'),'utf8'));
  const earlierRuns=[];
  if (executionId) {
    // Fail closed if the bounded run-history check cannot establish deduplication.
    for(let page=1;page<=3;page++){
      const data=await githubRequest(`/actions/workflows/refresh.yml/runs?branch=main&event=workflow_dispatch&per_page=100&page=${page}`,{token:process.env.GH_TOKEN});
      if(!Array.isArray(data?.workflow_runs))throw new Error('Refresh history unavailable');
      earlierRuns.push(...data.workflow_runs);
      if(data.workflow_runs.length<100 || data.workflow_runs.some(run=>Date.parse(run.created_at)<Date.parse(targetAt)-86400000))break;
      if(page===3)throw new Error('Refresh history incomplete');
    }
  }
  const result=prepareRefresh({targetAt,executionId,runId,priorStatus,earlierRuns});
  await appendFile(process.env.GITHUB_OUTPUT,`collect=${result.collect}\n`);
  const {collect,...metadata}=result;
  await appendFile(process.env.GITHUB_ENV,`REFRESH_RUN_METADATA=${JSON.stringify(metadata)}\n`);
  console.log(result.collect?'Refresh admitted.':'Duplicate target skipped without source requests.');
}
