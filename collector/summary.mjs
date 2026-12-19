import { appendFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { validateStatus } from '../shared/feed.mjs';
import { STREAMS } from '../shared/sources.mjs';
import { SOURCE_GROUPS } from '../shared/categories.mjs';

export function formatRefreshSummary(status) {
  validateStatus(status);
  const states = status.streams || status.categories || {};
  const keys = Object.keys(status.streams ? STREAMS : SOURCE_GROUPS).filter(key => states[key]);
  const lines = [
    `Outcome: ${status.outcome}`, '', status.message, '',
    `Last attempt: ${status.lastAttemptAt}`, '',
  ];
  if(status.refreshRun)lines.push(`Trigger: ${status.refreshRun.trigger}`,`Target (UTC): ${status.refreshRun.targetAt||'Manual refresh'}`,`Started (UTC): ${status.refreshRun.startedAt}`,`Completed (UTC): ${status.refreshRun.completedAt}`,`Actions run: ${status.refreshRun.runId}`,'');
  if (keys.length) lines.push(
    '| Source / category | Outcome | Last successful refresh (UTC) |',
    '| --- | --- | --- |',
    ...keys.map(key => `| ${key} | ${states[key].outcome} | ${states[key].lastSuccessfulRefreshAt || 'Never'} |`),
    '',
  );
  if(status.providers)lines.push('Unavailable or pending sources:','',...Object.entries(status.providers).filter(([,provider])=>!provider.active).map(([key,provider])=>`- ${key}: ${provider.message}`),'');
  return lines.join('\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const status = JSON.parse(await readFile(resolve(process.argv[2] || 'job-data', 'status.json'), 'utf8'));
  const summary = formatRefreshSummary(status);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  else process.stdout.write(summary);
}
