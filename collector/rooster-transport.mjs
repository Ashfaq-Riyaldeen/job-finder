import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

export const ROOSTER_SEARCH = 'https://api.rooster.jobs/jobSearch/jobs/search';
export class RoosterError extends Error {
  constructor(code) { super('Rooster collection unavailable'); this.code = code; }
}
export const requireRooster = (condition, code = 'structure') => { if (!condition) throw new RoosterError(code); };
const denied = new BlockList();
for (const [address, prefix] of [
  ['0.0.0.0',8], ['10.0.0.0',8], ['100.64.0.0',10], ['127.0.0.0',8],
  ['169.254.0.0',16], ['172.16.0.0',12], ['192.0.0.0',24], ['192.0.2.0',24],
  ['192.88.99.0',24], ['192.168.0.0',16], ['198.18.0.0',15], ['198.51.100.0',24],
  ['203.0.113.0',24], ['224.0.0.0',4], ['240.0.0.0',4],
]) denied.addSubnet(address, prefix, 'ipv4');
const global6 = new BlockList(); global6.addSubnet('2000::', 3, 'ipv6');
for (const [address,prefix] of [['2001::',23],['2001:db8::',32],['2002::',16],['3fff::',20]]) denied.addSubnet(address,prefix,'ipv6');
export function publicAddress(address) {
  const family = isIP(address);
  return family === 4 ? !denied.check(address,'ipv4') : family === 6 && global6.check(address,'ipv6') && !denied.check(address,'ipv6');
}
export function roosterRequest(input, options) {
  requireRooster(input === ROOSTER_SEARCH, 'target');
  requireRooster(options && Object.keys(options).every(key => key === 'body'), 'headers');
  const body = options.body;
  requireRooster(body && Object.keys(body).sort().join(',') === 'filters,limit,page,query' &&
    Array.isArray(body.query) && body.query.length === 0 &&
    Number.isInteger(body.limit) && body.limit >= 1 && body.limit <= 50 &&
    Number.isInteger(body.page) && body.page >= 1 && body.page <= 25 &&
    body.filters && Object.keys(body.filters).join(',') === 'country' && body.filters.country === 'Sri Lanka', 'body');
  return JSON.stringify(body);
}
export function parseRoosterJson(text) {
  let depth = 0, quoted = false, escaped = false;
  for (const char of text) {
    if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; }
    else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') requireRooster(++depth <= 32, 'depth');
    else if (char === '}' || char === ']') depth--;
  }
  let value;
  try { value = JSON.parse(text); } catch { throw new RoosterError('json'); }
  let nodes = 0;
  function visit(item) {
    requireRooster(++nodes <= 100000, 'structure');
    if (typeof item === 'string') requireRooster(item.length <= 200000, 'field-size');
    if (item && typeof item === 'object') for (const [key, child] of Object.entries(item)) {
      requireRooster(key.length <= 200, 'field-size'); visit(child);
    }
  }
  visit(value); return value;
}

// Native HTTPS never reads proxy settings, browser profiles, cookies or credentials.
// The module queue covers every Rooster transport instance, including diagnostics.
let tail = Promise.resolve(), lastFinished = -Infinity;
let cooldownUntil = 0;
export function createRoosterTransport({ lookupImpl = lookup, requestImpl = https.request, wait = delay, clock = Date.now, timeoutMs = 15000, maxBytes = 5 * 1024 * 1024, nextAllowedAt } = {}) {
  let requests = 0;
  const request = (input, options) => {
    const payload = roosterRequest(input, options);
    const run = tail.then(async () => {
      const notBefore = Math.max(cooldownUntil, Date.parse(nextAllowedAt) || 0);
      if (clock() < notBefore) {
        const error = new RoosterError('rate-limit'); error.nextAllowedAt = new Date(notBefore).toISOString(); throw error;
      }
      requireRooster(++requests <= 25, 'budget');
      await wait(Math.max(0, 10000 - (clock() - lastFinished)));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const aborted = new Promise((_,reject) => controller.signal.addEventListener('abort', () => reject(new RoosterError('timeout')), {once:true}));
        return await Promise.race([aborted, (async () => {
          const addresses = await lookupImpl('api.rooster.jobs', {all:true});
          requireRooster(addresses.length && addresses.every(row => publicAddress(row.address) && isIP(row.address) === row.family), 'dns');
          requireRooster(!controller.signal.aborted, 'timeout');
          const selected = addresses.find(row => row.family === 4) || addresses[0];
          return await new Promise((resolve,reject) => {
            const req = requestImpl({
              hostname:'api.rooster.jobs', port:443, path:'/jobSearch/jobs/search', method:'POST',
              servername:'api.rooster.jobs', rejectUnauthorized:true, agent:false, signal:controller.signal,
              lookup:(_host,opts,cb) => opts.all ? cb(null,[selected]) : cb(null,selected.address,selected.family),
              headers:{Accept:'application/json','Content-Type':'application/json','Accept-Encoding':'identity',
                Origin:'https://rooster.jobs',Referer:'https://rooster.jobs/',
                'User-Agent':'LankaEngineeringJobs/1.0 (+https://github.com/Ashfaq-Riyaldeen/job-finder)',
                'Content-Length':Buffer.byteLength(payload)},
            }, res => {
              const fail = code => { res.destroy(); reject(new RoosterError(code)); };
              if (res.statusCode === 429) {
                const retry = res.headers['retry-after'];
                const until = /^\d+$/.test(retry || '') ? clock() + Number(retry)*1000 : Date.parse(retry);
                cooldownUntil = Math.max(clock()+86400000, Number.isFinite(until) && until <= 253402300799999 ? until : 0);
                const error = new RoosterError('rate-limit'); error.nextAllowedAt = new Date(cooldownUntil).toISOString();
                res.destroy(); reject(error); return;
              }
              if ([401,403].includes(res.statusCode)) return fail('security-challenge');
              if (res.statusCode < 200 || res.statusCode >= 300) return fail('http');
              if (!/^application\/json(?:\s*;|$)/i.test(res.headers['content-type'] || '') ||
                  (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity')) return fail('content-type');
              if (Number(res.headers['content-length']) > maxBytes) return fail('response-size');
              let size = 0; const chunks = [];
              res.on('error', () => reject(new RoosterError('network')));
              res.on('data', chunk => { size += chunk.length; if (size > maxBytes) fail('response-size'); else chunks.push(chunk); });
              res.on('end', () => { try { resolve(parseRoosterJson(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)))); } catch (error) { reject(error instanceof RoosterError ? error : new RoosterError('json')); } });
            });
            req.on('error', () => reject(new RoosterError(controller.signal.aborted ? 'timeout' : 'network')));
            req.end(payload);
          });
        })()]);
      } finally { clearTimeout(timer); lastFinished = clock(); }
    });
    tail = run.catch(() => {}); return run;
  };
  request.json = request; request.stats = () => ({requests}); return request;
}
