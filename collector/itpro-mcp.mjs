import { setTimeout as delay } from 'node:timers/promises';
import { setDefaultResultOrder } from 'node:dns';
import { SourceAccessError } from './source-transport.mjs';

setDefaultResultOrder('ipv4first');
export const ITPRO_MCP_URL = 'https://mcp.itpro.lk/mcp';
const LIMIT = 2 * 1024 * 1024;
export class McpError extends Error {
  constructor(code) { super('ITPro public interface unavailable'); this.code = code; }
}
function parseJson(text) {
  try { return JSON.parse(text); } catch { throw new McpError('MCP_INVALID_JSON'); }
}
export async function readRpc(response, id) {
  const type = response.headers.get('content-type') || '';
  if (!/^(?:application\/json|text\/event-stream)\b/i.test(type) || !response.body) throw new McpError('MCP_CONTENT_TYPE');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  const stream = /^text\/event-stream\b/i.test(type);
  let buffer = '', bytes = 0;
  function frame(value) {
    const data = value.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).replace(/^ /, '')).join('\n');
    if (!data) return null;
    const rpc = parseJson(data);
    if (rpc.id !== id) { if (rpc.method && rpc.id == null) return null; throw new McpError('MCP_RESPONSE_ID'); }
    return rpc;
  }
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (value) { bytes += value.byteLength; if (bytes > LIMIT) throw new McpError('MCP_RESPONSE_LIMIT'); buffer += decoder.decode(value, { stream: true }); }
      if (done) buffer += decoder.decode();
      if (stream) {
        let match;
        while ((match = /\r?\n\r?\n/.exec(buffer))) {
          const result = frame(buffer.slice(0, match.index)); buffer = buffer.slice(match.index + match[0].length);
          if (result) return result;
        }
        if (done && buffer.trim()) { const result = frame(buffer); if (result) return result; }
      } else if (done) {
        const result = parseJson(buffer); if (result?.id !== id) throw new McpError('MCP_RESPONSE_ID'); return result;
      }
      if (done) throw new McpError('MCP_MISSING_RESPONSE');
    }
  } finally { await reader.cancel().catch(() => {}); }
}
export function toolData(rpc) {
  if (rpc?.jsonrpc !== '2.0' || rpc.error || rpc.result?.isError || !rpc.result) throw new McpError('MCP_TOOL_ERROR');
  const result = rpc.result;
  const data = result.structuredContent ?? parseJson((result.content || []).filter(block => block.type === 'text').map(block => block.text).join('\n'));
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new McpError('MCP_TOOL_DATA');
  return data;
}
export function createItproMcpClient({ fetchImpl = fetch, wait = delay, clock = Date.now } = {}) {
  const started = clock(); let last = -Infinity, requests = 0, nextId = 0, initialized = false;
  let protocol = '2025-03-26', session;
  let queue = Promise.resolve();
  async function request(method, params, notification = false) {
    const id = notification ? undefined : ++nextId;
    for (let attempt = 0; attempt < 3; attempt++) {
      const pause = Math.max(0, 10000 - (clock() - last));
      if (++requests > 120 || clock() + pause - started >= 20 * 60000) throw new McpError('MCP_BUDGET');
      await wait(pause); last = clock();
      const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'User-Agent': 'LankaEngineeringJobs/1.0 (+https://github.com/Ashfaq-Riyaldeen/job-finder)' };
      if (initialized || method !== 'initialize') headers['MCP-Protocol-Version'] = protocol;
      if (session) headers['Mcp-Session-Id'] = session;
      let response;
      try {
        response = await fetchImpl(ITPRO_MCP_URL, { method: 'POST', headers, redirect: 'error', signal: AbortSignal.timeout(15000), body: JSON.stringify({ jsonrpc: '2.0', ...(notification ? {} : { id }), method, params }) });
      } catch { if (attempt === 2) throw new McpError('MCP_NETWORK'); continue; }
      if (response.status === 403 && response.headers.get('cf-mitigated') === 'challenge') { await response.body?.cancel(); throw new SourceAccessError('SOURCE_CHALLENGE'); }
      if (!response.ok) {
        await response.body?.cancel();
        if (![429, 500, 502, 503, 504].includes(response.status) || attempt === 2) throw new McpError('MCP_HTTP');
        const retry = response.headers.get('retry-after');
        const pauseRetry = retry ? /^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - clock() : 10000;
        if (!Number.isFinite(pauseRetry) || clock() + Math.max(0, pauseRetry) - started >= 20 * 60000) throw new McpError('MCP_BUDGET');
        await wait(Math.max(0, pauseRetry)); continue;
      }
      const responseSession = response.headers.get('mcp-session-id');
      if (responseSession) { if (responseSession.length > 256) throw new McpError('MCP_SESSION'); session = responseSession; }
      if (notification) { await response.body?.cancel(); return; }
      let rpc;
      try { rpc = await readRpc(response, id); } catch (error) { if (error instanceof McpError) throw error; throw new McpError('MCP_READ'); }
      if (rpc?.jsonrpc !== '2.0' || rpc.error || !rpc.result) throw new McpError('MCP_PROTOCOL');
      return rpc;
    }
  }
  async function initialize() {
    const rpc = await request('initialize', { protocolVersion: protocol, capabilities: {}, clientInfo: { name: 'LankaEngineeringJobs', version: '1.0' } });
    if (!['2025-03-26', '2025-06-18'].includes(rpc.result.protocolVersion) || !rpc.result.capabilities?.tools) throw new McpError('MCP_CAPABILITIES');
    protocol = rpc.result.protocolVersion;
    await request('notifications/initialized', {}, true); initialized = true;
  }
  return {
    callTool(name, args) {
      if (!['search_jobs', 'get_job_details'].includes(name)) return Promise.reject(new McpError('MCP_UNAPPROVED_TOOL'));
      const valid = args && (name === 'get_job_details'
        ? Object.keys(args).length === 1 && Number.isSafeInteger(args.job_id) && args.job_id > 0
        : Object.keys(args).every(key => ['query','page','per_page'].includes(key)) && typeof args.query === 'string' && args.query.trim().length > 0 && args.query.length <= 100 && (args.page == null || Number.isSafeInteger(args.page) && args.page > 0) && (args.per_page == null || Number.isInteger(args.per_page) && args.per_page >= 1 && args.per_page <= 20));
      if (!valid) return Promise.reject(new McpError('MCP_UNAPPROVED_ARGUMENTS'));
      const run = queue.then(async () => {
        if (!initialized) await initialize();
        return toolData(await request('tools/call', { name, arguments: args }));
      });
      queue = run.catch(() => {}); return run;
    },
    stats: () => ({ requests, elapsedMs: clock() - started }),
  };
}
