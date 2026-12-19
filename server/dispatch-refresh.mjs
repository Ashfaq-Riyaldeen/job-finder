import { targetForSchedule } from '../shared/refresh-schedule.mjs';
import { githubRequest } from './github.mjs';
export async function dispatchRefresh(metadata, { env = process.env, now = Date.now(), fetchImpl } = {}) {
  if (env.VERCEL_ENV !== 'production' || metadata.namespace !== 'default' || metadata.source !== 'static'
    || !/^[A-Za-z0-9_-]{1,120}$/.test(metadata.executionId || '')) throw new Error('Invalid refresh invocation');
  const targetAt = targetForSchedule(metadata.name, metadata.scheduledAt, now);
  const result = await githubRequest('/actions/workflows/refresh.yml/dispatches', { token: env.GITHUB_REFRESH_TOKEN, method: 'POST', body: { ref: 'main', inputs: { target_at: targetAt, execution_id: metadata.executionId } }, fetchImpl });
  if (result !== undefined && (!result || !Number.isSafeInteger(result.workflow_run_id) || result.workflow_run_id < 1)) throw new Error('Dispatch acknowledgement unavailable');
  return { targetAt, ...(result ? {runId: String(result.workflow_run_id)} : {}) };
}
