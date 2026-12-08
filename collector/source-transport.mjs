import { setTimeout as delay } from 'node:timers/promises';
import { setDefaultResultOrder } from 'node:dns';

// Some source hosts advertise IPv6 addresses that cannot be reached by the runner.
setDefaultResultOrder('ipv4first');
export class SourceAccessError extends Error {
  constructor(code) { super(code === 'SOURCE_CHALLENGE' ? 'Source security challenge (HTTP 403)' : 'Source access unavailable'); this.code = code; }
}
export function createSourceTransport(source, { fetchImpl = fetch, wait = delay, clock = Date.now } = {}) {
  const origin = source === 'itpro' ? 'https://itpro.lk' : 'https://www.topjobs.lk';
  const spacing = source === 'itpro' ? 10000 : 2000;
  const started = clock(); let last = -Infinity; let requests = 0;
  return async input => {
    const url = new URL(input);
    const allowed = source === 'itpro'
      ? /^\/(?:rss\/[a-z-]+\/|jobs\/[a-z-]+\/|job\/\d+\/[a-z0-9-]+\/)$/i.test(url.pathname)
      : /^\/(?:applicant\/vacancybyfunctionalarea\.jsp|employer\/(?:JobAdvertismentServlet|advertismentpreview\.jsp))$/.test(url.pathname);
    if (url.origin !== origin || !allowed || url.username || url.password || /%|\\|;/.test(url.pathname)) throw new Error('Unapproved source target');
    const allowedParams = source === 'itpro' ? ['p', 'page'] : ['FA', 'jst', 'jc', 'ac', 'ec', 'rid', 'pg'];
    if ([...url.searchParams.keys()].some(key => !allowedParams.includes(key))) throw new Error('Unapproved source query');
    for (let attempt = 0; attempt < 3; attempt++) {
      const pause = Math.max(0, spacing - (clock() - last));
      if (++requests > 100 || clock() + pause - started > 15 * 60000) throw new Error('Source budget exhausted');
      await wait(pause); last = clock();
      let response;
      try { response = await fetchImpl(url, { redirect: 'error', signal: AbortSignal.timeout(15000), headers: { 'User-Agent': 'LankaEngineeringJobs/1.0 (+https://github.com/Ashfaq-Riyaldeen/job-finder)' } }); }
      catch { if (attempt === 2) throw new Error('Source unavailable'); continue; }
      if (response.ok) return response;
      if (response.status === 403 && response.headers.get('cf-mitigated') === 'challenge') throw new SourceAccessError('SOURCE_CHALLENGE');
      if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) throw new Error('Source unavailable');
      const retry = response.headers.get('retry-after');
      const pauseRetry = retry ? /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - clock() : spacing;
      if (!Number.isFinite(pauseRetry) || clock() + Math.max(0, pauseRetry) - started > 15 * 60000) throw new Error('Retry exceeds source budget');
      await wait(Math.max(0, pauseRetry));
    }
    throw new Error('Source unavailable');
  };
}
