import { githubRequest, GitHubUnavailable } from '../server/github.mjs';

export async function GET() {
  try {
    const ref = await githubRequest('/git/ref/heads/job-data', {token:process.env.GITHUB_REFRESH_TOKEN});
    if (!/^[a-f0-9]{40}$/.test(ref?.object?.sha) || ref?.object?.type !== 'commit') throw new Error();
    return Response.json({object:{sha:ref.object.sha}}, {headers:{'Cache-Control':'no-store','Vercel-CDN-Cache-Control':'public, s-maxage=60'}});
  } catch (error) {
    const unavailable = error instanceof GitHubUnavailable ? error : new GitHubUnavailable();
    return Response.json({message:'Feed revision temporarily unavailable'}, {status:unavailable.status,headers:{'Cache-Control':'no-store','Retry-After':unavailable.retryAfter}});
  }
}
