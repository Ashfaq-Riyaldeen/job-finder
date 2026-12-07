import { it, expect } from 'vitest';
import { createTransport } from '../collector/transport.mjs';
it('refuses API, downstream, credential, and encoded paths', async () => {
  const request = createTransport({ fetchImpl: () => { throw new Error('must not fetch'); } });
  for (const url of ['https://eight5.lk/api/jobs', 'https://linkedin.com/jobs', 'https://x:secret@eight5.lk/jobs', 'https://eight5.lk/%61pi/jobs']) await expect(request(url)).rejects.toThrow('Unapproved');
});
it('honors Retry-After and sequential spacing with a fake clock', async () => {
  let time = 0; let calls = 0; const waits = [];
  const request = createTransport({ clock: () => time, wait: async n => { waits.push(n); time += n; }, fetchImpl: async () => ++calls === 1 ? new Response('', { status: 429, headers: { 'Retry-After': '5' } }) : new Response('ok') });
  expect((await request('https://eight5.lk/jobs')).ok).toBe(true);
  await request('https://eight5.lk/jobs');
  expect(waits).toContain(5000); expect(waits).toContain(2000);
});
