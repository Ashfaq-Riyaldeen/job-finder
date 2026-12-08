import { setDefaultResultOrder } from 'node:dns';
import { setTimeout } from 'node:timers/promises';
setDefaultResultOrder('ipv4first');
const targets = ['https://itpro.lk/rss/software-engineering/', 'https://itpro.lk/api/v1/jobs', 'https://itpro.lk/jobs/software-engineering/'];
for (const [index, target] of targets.entries()) {
  if (index) await setTimeout(10000);
  try {
    const response = await fetch(target, { redirect: 'manual', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'LankaEngineeringJobs/1.0 (+https://github.com/Ashfaq-Riyaldeen/job-finder)' } });
    const reader = response.body?.getReader(), first = reader ? await reader.read() : null;
    const prefix = new TextDecoder().decode(first?.value || new Uint8Array());
    await reader?.cancel();
    console.log(JSON.stringify({ node: process.version, path: new URL(target).pathname, status: response.status, contentType: response.headers.get('content-type'), server: response.headers.get('server'), rss: /<rss\b/i.test(prefix), redirect: response.headers.has('location') }));
  } catch (error) { console.log(JSON.stringify({ node: process.version, path: new URL(target).pathname, error: error.name, code: error.cause?.code || null })); }
}
