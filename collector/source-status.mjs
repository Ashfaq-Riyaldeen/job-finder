import { readFile, stat } from 'node:fs/promises';
import { validateStatus } from '../shared/feed.mjs';

// Shared by read-only checks. Scheduled refresh supplies its data branch status
// directly; an absent local cache means no known prior cooldown.
export async function readSourceStatus(path='.cache/job-data/status.json') {
  try {
    if ((await stat(path)).size > 1024*1024) throw new Error();
    return validateStatus(JSON.parse(await readFile(path,'utf8')));
  } catch(error) {
    if(error.code==='ENOENT')return {};
    throw new Error('Invalid source status');
  }
}
export function statusArgument(args) {
  const index=args.indexOf('--status');
  if(index<0)return undefined;
  if(!args[index+1]||args[index+1].startsWith('--'))throw new Error('Missing status path');
  return args[index+1];
}
