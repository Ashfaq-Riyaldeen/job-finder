import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { validateFeed, validateStatus, isoDate } from '../shared/feed.mjs';
import { assertMultiPublication } from './publication.mjs';

// Execute trusted code from main, never code from the data branch.
const directory = resolve(process.argv[2] || '.cache/job-data');
const git = (...args) => execFileSync('git', args, { cwd: directory, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const allowed = ['jobs.json', 'status.json', 'seen.json', 'vercel.json'];
if (process.env.GITHUB_ACTIONS !== 'true' || process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Publishing requires the main Actions workflow');
if (git('branch', '--show-current') !== 'job-data') throw new Error('Publishing requires job-data');
const feed = validateFeed(JSON.parse(await readFile(resolve(directory, 'jobs.json'), 'utf8')));
const status = validateStatus(JSON.parse(await readFile(resolve(directory, 'status.json'), 'utf8')));
if ((feed.schemaVersion===3)!==(status.schemaVersion===3)) throw new Error('Feed and status schemas must migrate together');
const verifiedPartial=status.schemaVersion===2&&status.outcome==='partial'&&Object.values(status.categories).some(c=>c.outcome==='success');
const ledger = JSON.parse(await readFile(resolve(directory, 'seen.json'), 'utf8'));
if (status.schemaVersion===3) {
  assertMultiPublication(JSON.parse(git('show','HEAD:jobs.json')),JSON.parse(git('show','HEAD:seen.json')),JSON.parse(git('show','HEAD:status.json')),feed,ledger,status);
} else {
  if (status.outcome !== 'success' && !verifiedPartial && git('diff', 'HEAD', '--', 'jobs.json', 'seen.json')) throw new Error('Unsuccessful refresh must preserve last good data');
  if (!ledger || Object.values(ledger).some(value => !isoDate(value))) throw new Error('Invalid ledger');
}
const config = JSON.parse(await readFile(resolve(directory, 'vercel.json'), 'utf8'));
if (config.git?.deploymentEnabled !== false) throw new Error('Data deployments must stay disabled');
git('add', '--', ...allowed);
const changed = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
if (changed.some(file => !allowed.includes(file))) throw new Error('Refusing unexpected data files');
if (!changed.length) { console.log('Data unchanged'); process.exit(0); }
git('-c', 'user.name=github-actions[bot]', '-c', 'user.email=41898282+github-actions[bot]@users.noreply.github.com', 'commit', '-m', 'Update job data');
git('push', 'origin', 'HEAD:refs/heads/job-data');
console.log('Published job-data');
