const ROOT = 'https://api.github.com/repos/Ashfaq-Riyaldeen/job-finder';
export class GitHubUnavailable extends Error {
  constructor(status = 503, retryAfter = '60') { super('Refresh service unavailable'); this.status = status; this.retryAfter = retryAfter; }
}
/** @param {string} path @param {{token?:string, method?:string, body?:unknown, fetchImpl?:typeof fetch}} options */
export async function githubRequest(path, { token, method = 'GET', body, fetchImpl = fetch } = {}) {
  const allowed = path === '/git/ref/heads/job-data' || path === '/actions/workflows/refresh.yml/dispatches' || /^\/actions\/workflows\/refresh\.yml\/runs\?branch=main&event=workflow_dispatch&per_page=100&page=[1-3]$/.test(path);
  if (!allowed || !token || /[\r\n]/.test(token)) throw new GitHubUnavailable();
  if ((method === 'POST') !== path.endsWith('/dispatches') || !['GET','POST'].includes(method)) throw new GitHubUnavailable();
  let response;
  try { response = await fetchImpl(ROOT + path, { method, redirect: 'error', signal: AbortSignal.timeout(15000), headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}`, 'X-GitHub-Api-Version': '2026-03-10', 'User-Agent': 'LankaEngineeringJobs/1.0', ...(body ? {'Content-Type':'application/json'} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}) }); }
  catch { throw new GitHubUnavailable(); }
  if (!response.ok) {
    const retry = response.headers.get('retry-after');
    throw new GitHubUnavailable([403,429].includes(response.status) ? 429 : 503, /^\d{1,6}$/.test(retry || '') ? retry : '60');
  }
  if (response.status === 204) return undefined;
  if (!/^application\/json\b/i.test(response.headers.get('content-type') || '')) throw new GitHubUnavailable();
  const reader = response.body.getReader(); let size = 0, text = ''; const decoder = new TextDecoder();
  try {
    for (;;) { const {done,value} = await reader.read(); if (done) break; size += value.length; if (size > 2 * 1024 * 1024) { await reader.cancel(); throw new Error(); } text += decoder.decode(value,{stream:true}); }
    text += decoder.decode(); return JSON.parse(text);
  } catch { throw new GitHubUnavailable(); }
}
