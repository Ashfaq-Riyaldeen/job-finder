import { setTimeout as delay } from 'node:timers/promises';

// Not used until a permitted Eight5 method is documented and implemented.
export function createTransport({ fetchImpl = fetch, wait = delay, clock = Date.now } = {}) {
  const started = clock();
  let requests = 0;
  let lastStarted = -Infinity;
  return async function request(input) {
    const url = new URL(input);
    if (url.origin !== 'https://eight5.lk' || /^\/api(?:\/|$)/i.test(url.pathname) || /%|\\/.test(url.pathname) || url.username || url.password) throw new Error('Unapproved request target');
    for (let attempt = 0; attempt <= 2; attempt++) {
      const pause = Math.max(0, 2000 - (clock() - lastStarted));
      if (++requests > 100 || clock() + pause - started >= 8 * 60000) throw new Error('Collection budget exhausted');
      await wait(pause);
      lastStarted = clock();
      let response;
      try { response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'LankaEngineeringJobs/1.0 (+https://github.com/Ashfaq-Riyaldeen/job-finder)' } }); }
      catch (error) { if (attempt === 2) throw error; continue; }
      if (response.ok) return response;
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) throw new Error('Source request failed');
      const retry = response.headers.get('retry-after');
      const retryDelay = retry ? (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - clock()) : 2000 * (attempt + 1);
      if (!Number.isFinite(retryDelay) || clock() + Math.max(0, retryDelay) - started >= 8 * 60000) throw new Error('Retry exceeds collection budget');
      await wait(Math.max(0, retryDelay));
    }
    throw new Error('Source unavailable');
  };
}
