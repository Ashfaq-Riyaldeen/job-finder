import https from 'node:https';
import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

export class PublicSourceError extends Error {
  constructor(code) { super('Source collection unavailable'); this.code = code; }
}
export const check = (condition, code = 'structure') => { if (!condition) throw new PublicSourceError(code); };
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
export function parsePublicJson(text) {
  let depth = 0, quoted = false, escaped = false;
  for (const char of text) {
    if (quoted) { if (escaped) escaped = false; else if (char === '\\') escaped = true; else if (char === '"') quoted = false; }
    else if (char === '"') quoted = true;
    else if (char === '{' || char === '[') check(++depth <= 32, 'depth');
    else if (char === '}' || char === ']') depth--;
  }
  let value;
  try { value = JSON.parse(text); } catch { throw new PublicSourceError('json'); }
  let nodes = 0;
  function visit(item) {
    check(++nodes <= 100000, 'structure');
    if (typeof item === 'string') check(item.length <= 200000, 'field-size');
    if (item && typeof item === 'object') for (const [key, child] of Object.entries(item)) {
      check(key.length <= 200, 'field-size'); visit(child);
    }
  }
  visit(value); return value;
}

function decodeResponse(bytes,type){const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);return type==='json'?parsePublicJson(text):text;}
// Native HTTPS never reads proxy settings, browser profiles, cookies or credentials.
// Queues and cooldowns are shared across instances by exact hostname.
const hosts = new Map();
export function createPublicTransport({ buildRequest, maxRequests=25, lookupImpl = lookup, requestImpl = https.request, wait = delay, clock = Date.now, timeoutMs = 15000, maxBytes = 5 * 1024 * 1024, nextAllowedAt } = {}) {
  let requests = 0;
  const request = (input, options) => {
    const spec = buildRequest(input, options);
    const url = new URL(spec.url), payload=spec.payload;
    check(url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&!url.hash,'target');
    if(!hosts.has(url.hostname))hosts.set(url.hostname,{tail:Promise.resolve(),lastFinished:-Infinity,cooldownUntil:0});
    const host=hosts.get(url.hostname);
    const run = host.tail.then(async () => {
      const notBefore = Math.max(host.cooldownUntil, Date.parse(nextAllowedAt) || 0);
      if (clock() < notBefore) {
        const error = new PublicSourceError('rate-limit'); error.nextAllowedAt = new Date(notBefore).toISOString(); throw error;
      }
      check(++requests <= maxRequests, 'budget');
      await wait(Math.max(0, 10000 - (clock() - host.lastFinished)));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const aborted = new Promise((_,reject) => controller.signal.addEventListener('abort', () => reject(new PublicSourceError('timeout')), {once:true}));
        return await Promise.race([aborted, (async () => {
          const addresses = await lookupImpl(url.hostname, {all:true});
          check(addresses.length && addresses.every(row => publicAddress(row.address) && isIP(row.address) === row.family), 'dns');
          check(!controller.signal.aborted, 'timeout');
          const selected = addresses.find(row => row.family === 4) || addresses[0];
          return await new Promise((resolve,reject) => {
            const req = requestImpl({
              hostname:url.hostname, port:443, path:url.pathname+url.search, method:spec.method,
              servername:url.hostname, rejectUnauthorized:true, agent:false, signal:controller.signal,
              lookup:(_host,opts,cb) => opts.all ? cb(null,[selected]) : cb(null,selected.address,selected.family),
              headers:{Accept:spec.type==='json'?'application/json':'text/html','Accept-Encoding':'identity',
                'User-Agent':'LankaEngineeringJobs/1.0 (+https://github.com/Ashfaq-Riyaldeen/job-finder)',
                ...(payload?{'Content-Type':spec.contentType,'Content-Length':Buffer.byteLength(payload)}:{}),...spec.headers},
            }, res => {
              const fail = code => { res.destroy(); reject(new PublicSourceError(code)); };
              if (res.statusCode === 429) {
                const retry = res.headers['retry-after'];
                const until = /^\d+$/.test(retry || '') ? clock() + Number(retry)*1000 : Date.parse(retry);
                host.cooldownUntil = Math.max(clock()+86400000, Number.isFinite(until) && until <= 253402300799999 ? until : 0);
                const error = new PublicSourceError('rate-limit'); error.nextAllowedAt = new Date(host.cooldownUntil).toISOString();
                res.destroy(); reject(error); return;
              }
              if ([401,403].includes(res.statusCode)||res.headers['cf-mitigated']==='challenge') return fail('security-challenge');
              if (res.statusCode < 200 || res.statusCode >= 300) return fail('http');
              if (!(spec.type==='json'?/^application\/json(?:\s*;|$)/i:/^text\/html(?:\s*;|$)/i).test(res.headers['content-type'] || '') ||
                  (res.headers['content-encoding'] && res.headers['content-encoding'] !== 'identity')) return fail('content-type');
              if (Number(res.headers['content-length']) > maxBytes) return fail('response-size');
              let size = 0; const chunks = [];
              res.on('error', () => reject(new PublicSourceError('network')));
              res.on('data', chunk => { size += chunk.length; if (size > maxBytes) fail('response-size'); else chunks.push(chunk); });
              res.on('end', () => { try { resolve(decodeResponse(Buffer.concat(chunks),spec.type)); } catch (error) { reject(error instanceof PublicSourceError ? error : new PublicSourceError('json')); } });
            });
            req.on('error', () => reject(new PublicSourceError(controller.signal.aborted ? 'timeout' : 'network')));
            req.end(payload);
          });
        })()]);
      } finally { clearTimeout(timer); host.lastFinished = clock(); }
    });
    host.tail = run.catch(() => {}); return run;
  };
  request.json = request; request.stats = () => ({requests}); return request;
}
