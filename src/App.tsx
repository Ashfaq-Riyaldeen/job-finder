import { PROVIDERS, STREAMS, sourceMembership } from '../shared/sources.mjs';
import { BOARDS } from '../shared/boards.mjs';
import { GROUPS, SOURCE_GROUPS, jobGroups, jobLevels } from '../shared/categories.mjs';
import { useEffect, useMemo, useState } from 'react';
import { VISIBLE_ROLE_LABELS as ROLE_LABELS } from '../shared/eligibility.mjs';
import { validateFeed, validateStatus } from '../shared/feed.mjs';
import { nextCalendarBoundary, matchesPostingDay, recentDateOptions, postingDate } from '../shared/eligibility.mjs';

export type Job = { id: string; title: string; company: string; location?: string; employmentType?: string; levels: string[]; firstSeenAt: string; postedAt?: string; listingUrl: string; applyUrl?: string; groups?: string[]; sourceCategories?: string[]; seniority?: string; source?: string; postedOn?: string; sourceRecords?: Array<{source: string; listingUrl: string}> };
type Feed = { schemaVersion: number; source: string; lastSuccessfulRefreshAt: string | null; updatedAt?: string; jobs: Job[] };
type SourceState = {outcome: string; lastSuccessfulRefreshAt: string | null; message: string};
type Status = { outcome: string; message: string; lastAttemptAt: string; categories?: Record<string, SourceState>; streams?: Record<string, SourceState>; providers?: Record<string, {active: boolean; message?: string}> };
export const dateLabel = (value: string) => new Intl.DateTimeFormat('en-LK', { timeZone: 'Asia/Colombo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));

export function App() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState(false);
  const [statusError, setStatusError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');
  const [source, setSource] = useState('all');
  const [day, setDay] = useState('all');
  const [roles, setRoles] = useState<string[]>([]);
  const [refresh, setRefresh] = useState(0);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    let boundary: ReturnType<typeof setTimeout>;
    const tick = () => {
      const current = Date.now(); setNow(current);
      clearTimeout(boundary);
      boundary = setTimeout(tick, nextCalendarBoundary(current) - current + 10);
    };
    tick();
    const timer = setInterval(() => setNow(Date.now()), 60000);
    window.addEventListener('focus', tick); document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(timer); clearTimeout(boundary); window.removeEventListener('focus', tick); document.removeEventListener('visibilitychange', tick); };
  }, []);
  useEffect(() => {
    let active = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 15000);
    setLoading(true); setError(false); setStatusError(false);
    const stamp = Date.now();
    // Resolve one snapshot for both files: raw branch URLs can stay stale at
    // GitHub's CDN even when requested with no-store and a fresh query string.
    const revision = fetch(`/data/revision?t=${stamp}`, { cache: 'no-store', signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('Feed revision unavailable');
      const ref = await response.json();
      if (typeof ref.object?.sha !== 'string' || !/^[a-f0-9]{40}$/.test(ref.object.sha)) throw new Error('Invalid feed revision');
      return ref.object.sha as string;
    });
    const get = async (file: string) => {
      const sha = await revision;
      const response = await fetch(`/data/${sha}/${file}?t=${stamp}`, { cache: 'no-store', signal: abort.signal });
      if (!response.ok) throw new Error('Feed unavailable');
      return response.json();
    };
    Promise.allSettled([get('jobs.json').then(validateFeed), get('status.json').then(validateStatus)]).then(([jobs, state]) => {
      if (!active) return;
      if (jobs.status === 'fulfilled') setFeed(jobs.value); else setError(true);
      if (state.status === 'fulfilled') setStatus(state.value); else setStatusError(true);
      setLoading(false);
    }).finally(() => clearTimeout(timeout));
    return () => { active = false; clearTimeout(timeout); abort.abort(); };
  }, [refresh]);
  const jobs = useMemo(() => (feed?.jobs || []).filter(job =>
    jobLevels(job).length > 0 &&
    matchesPostingDay(job.postedAt || job.postedOn, day, now) &&
    (group==='all'||jobGroups(job).includes(group)) &&
    (source==='all'||sourceMembership(job).includes(source)) &&
    (!roles.length || jobLevels(job).some(role => roles.includes(role))) &&
    `${job.title} ${job.company} ${job.location || ''}`.toLowerCase().includes(query.trim().toLowerCase())
  ).sort((a, b) => (b.postedOn || postingDate(b.postedAt) || '').localeCompare(a.postedOn || postingDate(a.postedAt) || '') || (b.postedAt ? Date.parse(b.postedAt) : 0) - (a.postedAt ? Date.parse(a.postedAt) : 0) || a.id.localeCompare(b.id)), [feed, query, roles, now, group, day, source]);
  const unavailable = (status?.outcome==='failed'&&!feed?.jobs.length) || !feed || (!feed.lastSuccessfulRefreshAt && !feed.jobs.length && !status?.categories && !status?.streams) || status?.outcome === 'source-unavailable';
  const counts=Object.fromEntries(Object.keys(GROUPS).map(key=>[key,(feed?.jobs||[]).filter(job=>jobLevels(job).length&&matchesPostingDay(job.postedAt || job.postedOn,day,now)&&(source==='all'||sourceMembership(job).includes(source))&&jobGroups(job).includes(key)).length]));
  const stale = !status?.categories && !status?.streams && !!feed?.lastSuccessfulRefreshAt && now - Date.parse(feed.lastSuccessfulRefreshAt) > 36 * 3600000;
  const reset = () => { setQuery(''); setRoles([]); setGroup('all'); setDay('all'); setSource('all'); };
  return <>
    <header className="topbar"><a className="brand" href="/" aria-label="Lanka Engineering Jobs home"><span className="brand-mark">lj.</span><span>Lanka<span className="brand-light"> Engineering Jobs</span></span></a><span className="personal">A personal job board</span></header>
    <main>
      <section className="hero"><p className="eyebrow">SOFTWARE ENGINEERING · SRI LANKA</p><h1>Your next chapter,<br/><span>one opportunity away.</span></h1><p className="intro">A focused place for engineering, cloud, AI, data, and security roles. Find an opportunity, then head to the original listing to take the next step.</p><div className="hero-meta"><span className="dot"/> Job boards and employer careers. Scheduled at 9 a.m. and 4 p.m.<span className="timezone">All times in Sri Lanka</span></div></section>
      <section className="board" aria-label="Job board">
        <div className="board-heading"><div><p className="eyebrow">LISTINGS FROM THE LAST SEVEN DAYS</p><h2>Find your fit</h2></div><button className="refresh" disabled={loading} onClick={() => setRefresh(v => v + 1)}>{loading ? 'Checking…' : '↻ Refresh feed'}</button></div>
        <label className="search"><span aria-hidden="true">⌕</span><input type="search" aria-label="Search jobs" placeholder="Search by title, company, or location" value={query} onChange={e => setQuery(e.target.value)}/><kbd aria-hidden="true">SEARCH</kbd></label>
        <label className="date-filter">Listing date<select aria-label="Listing date" value={day} onChange={e => setDay(e.target.value)}><option value="all">Last 7 days</option>{recentDateOptions(now).map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
        <label className="date-filter">Job source<select aria-label="Job source" value={source} onChange={e=>setSource(e.target.value)}><option value="all">All sources</option>{Object.entries(PROVIDERS).filter(([,p])=>!('visible' in p)||p.visible!==false).map(([key,provider])=><option key={key} value={key}>{provider.label}{provider.active?'':' (pending)'}</option>)}</select></label>
        <div className="filters category-filters" role="group" aria-label="Job categories"><button aria-pressed={group==='all'} onClick={()=>setGroup('all')}>All categories</button>{Object.entries(GROUPS).map(([key,label])=><button key={key} aria-pressed={group===key} onClick={()=>setGroup(key)}>{label} ({counts[key]})</button>)}</div>
        <div className="filters" role="group" aria-label="Role levels"><button aria-pressed={!roles.length} onClick={() => setRoles([])}>All levels</button>{Object.entries(ROLE_LABELS).map(([key, label]) => <button key={key} aria-pressed={roles.includes(key)} onClick={() => setRoles(current => current.includes(key) ? current.filter(r => r !== key) : [...current, key])}>{label}</button>)}</div>
        <div className="feed-health" aria-live="polite">
          <span>{feed?.updatedAt ? `Feed updated: ${dateLabel(feed.updatedAt)}` : feed?.lastSuccessfulRefreshAt ? `Last successful refresh: ${dateLabel(feed.lastSuccessfulRefreshAt)}` : 'No successful source refresh yet'}</span>
          {status && <span>Last attempt: {dateLabel(status.lastAttemptAt)}</span>}
          {stale && <strong>Stale data — last successful refresh was over 36 hours ago.</strong>}
          {!status?.categories && !status?.streams && (status?.outcome === 'failed' || status?.outcome === 'partial') && <strong>The latest refresh did not complete. Showing the last good feed.</strong>}
          {status?.categories && group!=='all' && Object.entries(status.categories).filter(([key])=>(SOURCE_GROUPS as Record<string,string>)[key]===group).every(([,value])=>!value.lastSuccessfulRefreshAt) && <strong>This category has no successful source refresh yet.</strong>}
          {status?.categories && Object.entries(status.categories).filter(([key])=>group==='all'||(SOURCE_GROUPS as Record<string,string>)[key]===group).map(([key,value])=><span key={key}><strong>{key.replaceAll('_',' ')}: {value.outcome}</strong> · Last successful: {value.lastSuccessfulRefreshAt?dateLabel(value.lastSuccessfulRefreshAt):'Not yet refreshed'}{(!value.lastSuccessfulRefreshAt||now-Date.parse(value.lastSuccessfulRefreshAt)>36*3600000)?' · Stale or unavailable':''}</span>)}
          {status?.streams && <details className="source-health"><summary>Source refresh details{status.outcome !== 'success' ? ' · Some sources need attention' : ''}</summary>{Object.entries(PROVIDERS).filter(([,p])=>!('visible' in p)||p.visible!==false).map(([source, provider]) => {
            if (!provider.active) return <p key={source}><strong>{provider.label}: pending</strong> {'reason' in provider ? String(provider.reason) : ''}{BOARDS.filter(board=>board.source===source).length>0&&<span> Boards: {BOARDS.filter(board=>board.source===source).map(board=>board.label).join(', ')}.</span>}</p>;
            const states = Object.entries(STREAMS).filter(([,config])=>config.source===source&&(group==='all'||config.groups.includes(group))).map(([key])=>[key,status.streams![key]||{outcome:'pending',message:'Awaiting first refresh.',lastSuccessfulRefreshAt:null}] as [string,SourceState]);
            if (!states.length) return null;
            return <div key={source}><b>{provider.label}</b>{[...new Set(states.filter(([,state])=>state.outcome!=='success').map(([,state])=>state.message))].map(message=><p className="source-reason" key={message}>{message}</p>)}{states.map(([key, state]) => <p key={key}><strong>{key.split('/')[1].replaceAll('_',' ').replaceAll('-',' ')}: {state.outcome}</strong> · Last successful: {state.lastSuccessfulRefreshAt ? dateLabel(state.lastSuccessfulRefreshAt) : 'Not yet refreshed'}{state.outcome!=='pending'&&(!state.lastSuccessfulRefreshAt || now-Date.parse(state.lastSuccessfulRefreshAt)>36*3600000) ? ' · Stale or unavailable' : ''}</p>)}{BOARDS.filter(board=>board.source===source).map(board=>'enabled' in board && board.enabled===false && 'browseUrl' in board ? <p key={board.id}><a href={String(board.browseUrl)} target="_blank" rel="noopener noreferrer">{board.label} careers</a> · Automatic import unavailable.</p> : null)}</div>;
          })}</details>}
          {status?.streams && status.outcome !== 'success' && <strong>{status.message}</strong>}
          {statusError && <strong>Refresh status is unavailable.</strong>}
        </div>
        {error && <div className="notice" role="alert">The published feed could not be loaded. {feed ? 'Previously loaded results remain below.' : 'Please try refreshing again.'}</div>}
        {loading && !feed ? <div className="empty" role="status"><div className="empty-icon">↻</div><h3>Checking the board…</h3><p>Loading the latest published feed.</p></div> : <>
          {unavailable && <div className="notice source-notice"><span className="notice-symbol" aria-hidden="true">i</span><div><strong>{status?.streams ? 'Sources unavailable' : 'Eight5 source unavailable'}</strong><p>A complete source refresh is not available yet. No sample jobs are shown. Try again after the next refresh.</p><a href="https://eight5.lk/jobs" target="_blank" rel="noopener noreferrer">Browse Eight5 directly ↗</a></div></div>}
          <div className="results-meta"><span>{jobs.length} {jobs.length === 1 ? 'opportunity' : 'opportunities'}{roles.length || query || source !== 'all' ? ' matching your filters' : ''}</span><span>Newest posted first ↓</span></div>
          {jobs.length ? <div className="jobs">{jobs.map(job => <article className="job" key={job.id}><div className="job-top"><p className="company">{job.company || 'Company not provided'}</p>{now >= Date.parse(job.firstSeenAt) && now - Date.parse(job.firstSeenAt) < 48 * 3600000 && <span className="new">Newly found</span>}</div><h3>{job.title}</h3><p className="job-details">{[job.location, job.employmentType].filter(Boolean).join(' · ') || 'Location and employment type not provided'}</p><div className="tags">{[...new Set((job.sourceRecords || (job.source ? [{source:job.source}] : [{source:'eight5'}])).map(record=>record.source))].map(source=><span key={source}>{(PROVIDERS as Record<string,{label:string}>)[source]?.label}</span>)}{jobGroups(job).map(key=><span key={key}>{(GROUPS as Record<string,string>)[key]}</span>)}{jobLevels(job).map(r => <span key={r}>{ROLE_LABELS[r as keyof typeof ROLE_LABELS]}</span>)}</div><div className="job-bottom"><div><span>First found {dateLabel(job.firstSeenAt)}</span>{(job.postedAt || job.postedOn) && <span>{job.source === 'topjobs' ? 'Opened' : job.source === 'rooster' ? 'Listed' : 'Posted'} {job.postedAt ? dateLabel(job.postedAt) : new Intl.DateTimeFormat('en-LK',{timeZone:'UTC',dateStyle:'medium'}).format(new Date(`${job.postedOn}T00:00:00Z`))}</span>}</div><div className="job-actions"><a className="view-post" href={job.listingUrl} target="_blank" rel="noopener noreferrer">View post <span aria-hidden="true">&#8599;</span></a>{job.applyUrl && <a className="apply" href={job.applyUrl} target="_blank" rel="noopener noreferrer">Apply <span aria-hidden="true">&#8599;</span></a>}</div></div></article>)}</div> : <div className="empty"><div className="empty-icon" aria-hidden="true">⌕</div><h3>{query || roles.length || day !== 'all' || source !== 'all' ? 'No matches just yet' : unavailable ? 'Ready when the source is' : 'No recent roles found'}</h3><p>{query || roles.length || day !== 'all' || source !== 'all' ? 'Try a different search or broaden your role filters.' : unavailable ? 'Verified opportunities will appear here once live collection is enabled.' : 'No eligible roles were posted in the last seven Sri Lankan calendar dates. Check back after the next refresh.'}</p>{(query || roles.length > 0 || day !== 'all' || source !== 'all') && <button className="refresh" onClick={reset}>Clear filters</button>}</div>}
        </>}
      </section>
      <aside className="about-board"><span aria-hidden="true">↗</span><p><strong>A shorter search. A direct next step.</strong><br/>Associate, junior, graduate, and regular technology roles. Applications happen on the original listing.</p></aside>
    </main><footer><span>Lanka Engineering Jobs</span><span>Sources: {Object.entries(PROVIDERS).filter(([,provider])=>provider.active).map(([key,provider],index)=><span key={key}>{index ? ' · ' : ''}<a href={provider.url}>{provider.label}</a></span>)} · Independent personal project</span></footer>
  </>;
}
