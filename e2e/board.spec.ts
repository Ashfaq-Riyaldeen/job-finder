import { test, expect } from '@playwright/test';

const now = new Date().toISOString();
test('filters individual dates and combines date, category and role controls',async({page})=>{
 await page.clock.install({time:new Date('2026-12-07T10:00:00Z')});
 const results:Record<string,any>=Object.fromEntries(Object.keys(SOURCE_GROUPS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));
 results.devops.items=[{...job('today-cloud','Junior Cloud Engineer',['junior']),postedAt:'2026-12-07T02:00:00Z'},{...job('old-cloud','Associate Cloud Engineer',['associate']),postedAt:'2026-12-01T02:00:00Z'}];
 const result=reconcileGroups(emptyFeed(),{},results,'2026-12-07T10:00:00Z');
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'e'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:result.feed}));
 await page.route('**/data/*/status.json?*',r=>r.fulfill({json:result.status}));
 await page.goto('/');await expect(page.locator('article')).toHaveCount(2);
 await page.getByRole('combobox',{name:'Listing date'}).selectOption('6');await expect(page.locator('article')).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'Associate Cloud Engineer'})).toBeVisible();
 await page.getByRole('combobox',{name:'Listing date'}).selectOption('all');
 await page.getByRole('button',{name:'Junior',exact:true}).click();await expect(page.locator('article')).toHaveCount(1);
 await expect(page.getByRole('heading',{name:'Junior Cloud Engineer'})).toBeVisible();
 await page.getByRole('combobox',{name:'Listing date'}).selectOption('1');await expect(page.locator('article')).toHaveCount(0);
});
test('shows unavailable source rather than successful empty results when every category fails',async({page})=>{
 const failed=reconcileGroups(emptyFeed(),{},{},now);
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'d'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:failed.feed}));
 await page.route('**/data/*/status.json?*',r=>r.fulfill({json:failed.status}));
 await page.goto('/');await expect(page.getByText('Eight5 source unavailable',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:/^Security \(/}).click();
 await expect(page.getByText('This category has no successful source refresh yet.',{exact:true})).toBeVisible();
});
import { reconcileGroups } from '../collector/grouped-pipeline.mjs';
import { SOURCE_GROUPS } from '../shared/categories.mjs';
import { emptyFeed } from '../shared/feed.mjs';
import { reconcileSources } from '../collector/multi-pipeline.mjs';
import { STREAMS } from '../shared/sources.mjs';
test('refreshes recovered ITPro jobs and clears the former challenge and stale messages',async({page})=>{
 const stamp='2026-12-10T12:00:00Z',later='2026-12-10T12:01:00Z';await page.clock.install({time:new Date(stamp)});
 const results:Record<string,any>=Object.fromEntries(Object.keys(STREAMS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));
 const blocked={...results};for(const key of Object.keys(STREAMS).filter(key=>key.startsWith('itpro/')))blocked[key]={outcome:'partial',complete:false,reason:'security-challenge',items:[]};
 let next=reconcileSources(emptyFeed(),{},blocked,stamp),revision='9';
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:revision.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:next.feed}));await page.route('**/data/*/status.json?*',r=>r.fulfill({json:next.status}));
 await page.goto('/');await page.locator('details.source-health summary').click();await expect(page.getByText(/Source security challenge \(HTTP 403\)/)).toBeVisible();
 results['itpro/software-engineering'].items=[{title:'Software Developer',company:'Synthetic',listingUrl:'https://itpro.lk/job/42/synthetic/',postedAt:stamp,employmentType:'full-time',location:'Colombo'}];
 next=reconcileSources(next.feed,next.ledger,results,later,next.status);revision='8';await page.clock.fastForward(60010);
 await page.getByRole('button',{name:'Refresh feed'}).click();await expect(page.getByRole('heading',{name:'Software Developer',exact:true})).toBeVisible();
 await expect(page.getByText(/Source security challenge \(HTTP 403\)/)).toHaveCount(0);
 const itpro=page.locator('.source-health > div').filter({has:page.getByText('ITPro',{exact:true})});
 await expect(itpro.getByText('software engineering: success',{exact:true})).toBeVisible();await expect(itpro).not.toContainText('Not yet refreshed');await expect(itpro).not.toContainText('Stale or unavailable');
});
test('renders multi-source date-only listings, pending providers, and filters seven dates',async({page})=>{
 const stamp='2026-12-08T06:30:00Z';await page.clock.install({time:new Date(stamp)});
 const results:Record<string,any>=Object.fromEntries(Object.keys(STREAMS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));
 results['itpro/web-development'].items=[{title:'Web Developer',company:'Synthetic',listingUrl:'https://itpro.lk/job/42/synthetic/',postedOn:'2026-12-02'}];
 results['topjobs/software'].items=[{title:'Junior Cloud Engineer',company:'Synthetic',listingUrl:'https://www.topjobs.lk/employer/JobAdvertismentServlet?jc=00099',postedOn:'2026-12-08'}];
 const next=reconcileSources(emptyFeed(),{},results,stamp);
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'f'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:next.feed}));await page.route('**/data/*/status.json?*',r=>r.fulfill({json:next.status}));
 await page.goto('/');await expect(page.locator('article')).toHaveCount(2);
 await expect(page.locator('article').getByText(/^Opened (?:8 Dec 2026|Dec 8, 2026)$/)).toBeVisible();
 const card=page.locator('article').filter({has:page.getByRole('heading',{name:'Web Developer',exact:true})});
 await expect(card.getByText(/^Posted (?:2 Dec 2026|Dec 2, 2026)$/)).toBeVisible();await expect(card.getByText('ITPro',{exact:true})).toBeVisible();
 await page.getByText('Source refresh details',{exact:false}).click();
 const rooster=page.locator('.source-health > div').filter({has:page.getByText('Rooster',{exact:true})});
 await expect(rooster).toContainText('technology: success');
 await expect(page.getByText('Rooster: pending',{exact:true})).toHaveCount(0);
 await page.getByRole('combobox',{name:'Listing date'}).selectOption('6');await expect(page.locator('article')).toHaveCount(1);
 await page.getByRole('combobox',{name:'Listing date'}).selectOption('all');await page.getByRole('button',{name:'Junior',exact:true}).click();
 await expect(page.locator('article')).toHaveCount(1);await expect(page.getByRole('heading',{name:'Junior Cloud Engineer'})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('groups related roles, deduplicates cross-listed jobs, and shows source-specific failures',async({page})=>{
 const results: Record<string, any>=Object.fromEntries(Object.keys(SOURCE_GROUPS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));
 results.fullstack.items=[job('full','Full Stack Developer',['regular'])];
 results.devops.items=[job('cross','DevSecOps Engineer',['regular'])];
 results.security.items=[job('cross','DevSecOps Engineer',['regular'])];
 results.data_science.items=[job('data','Junior Data Analyst',['junior'])];
 const first=reconcileGroups(emptyFeed(),{},results,now);
 const partial=reconcileGroups(first.feed,first.ledger,{...results,cloud:{complete:false}},now,first.status);
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'c'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:partial.feed}));
 await page.route('**/data/*/status.json?*',r=>r.fulfill({json:partial.status}));
 await page.goto('/');await expect(page.locator('article')).toHaveCount(3);
 await page.getByRole('button',{name:/^DevOps & Cloud/}).click();await expect(page.locator('article')).toHaveCount(1);
 await expect(page.getByText('cloud: partial',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:/^Security \(/}).click();await expect(page.locator('article')).toHaveCount(1);
 await page.getByRole('button',{name:/^ML, AI & Data Science/}).click();await expect(page.getByRole('heading',{name:'Junior Data Analyst'})).toBeVisible();
 await page.getByRole('button',{name:'All categories',exact:true}).click();await expect(page.locator('article')).toHaveCount(3);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('shows View post for every card and Apply only when a safe source link exists',async({page})=>{
  await mockFeed(page,[job('view-only','Software Engineer',['regular']),{...job('apply-link','Associate Software Engineer',['associate']),applyUrl:'https://example.com/apply'}]);
  await page.goto('/');
  await expect(page.getByRole('link',{name:'View post',exact:true})).toHaveCount(2);
  await expect(page.getByRole('link',{name:'Apply',exact:true})).toHaveCount(1);
  await expect(page.getByRole('link',{name:'Apply',exact:true})).toHaveAttribute('href','https://example.com/apply');
  await expect(page.locator('article').filter({has:page.getByRole('heading',{name:'Software Engineer',exact:true})}).getByRole('link',{name:'View post',exact:true})).toHaveAttribute('href','https://eight5.lk/jobs/view-only');
  await expect(page.getByRole('link',{name:'Apply',exact:true})).toHaveAttribute('rel','noopener noreferrer');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('expires older calendar postings at Sri Lankan midnight without fetching new data', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-07T18:29:30Z') });
  await mockFeed(page, [{ ...job('boundary', 'Software Engineer', ['regular']), postedAt: '2026-12-01T10:00:00Z' }]);
  await page.goto('/');
  await expect(page.locator('article')).toHaveCount(1);
  await page.clock.fastForward(31000);
  await expect(page.locator('article')).toHaveCount(0);
});
// Synthetic records exist only in test interception, never in public/ or the app bundle.
const job = (id: string, title: string, levels: string[]) => ({ id: `https://eight5.lk/jobs/${id}`, title, levels, company: 'Synthetic Test Company', location: 'Colombo', firstSeenAt: now, postedAt: now, listingUrl: `https://eight5.lk/jobs/${id}` });
async function mockFeed(page: import('@playwright/test').Page, jobs: object[] = [], outcome = 'success', refreshed: string | null = now) {
  await page.route('**/data/revision{,?*}', route => route.fulfill({ json: { object: { sha: 'a'.repeat(40) } } }));
  await page.route('**/data/*/jobs.json?*', route => route.fulfill({ json: { schemaVersion: 1, source: 'eight5', lastSuccessfulRefreshAt: refreshed, jobs } }));
  await page.route('**/data/*/status.json?*', route => route.fulfill({ json: { schemaVersion: 1, source: 'eight5', lastAttemptAt: now, outcome, message: 'Synthetic test state' } }));
}
test('renders unavailable source with no synthetic production fallback', async ({ page }) => {
  await mockFeed(page, [], 'source-unavailable', null);
  await page.goto('/');
  await expect(page.getByText('Eight5 source unavailable', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ready when the source is' })).toBeVisible();
  await expect(page.locator('article')).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test('searches, filters mixed levels, excludes senior-only jobs, and uses safe source links', async ({ page }) => {
  await mockFeed(page, [job('mixed', 'Software Engineer / Associate Software Engineer', ['associate', 'regular']), job('senior', 'Senior Software Engineer', ['senior']), job('abbreviated', 'Sr. Full Stack Software Engineer', ['regular']), job('multi', 'Software Engineer / Senior Software Engineer', ['regular', 'senior'])]);
  await page.goto('/');
  await expect(page.locator('article')).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Senior', exact: true })).toHaveCount(0);
  await expect(page.getByText('Newly found', { exact: true })).toHaveCount(2);
  await expect(page.locator('article').getByText(/^Posted /)).toHaveCount(2);
  await page.getByRole('button', { name: 'Associate', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'View post' })).toHaveAttribute('href', 'https://eight5.lk/jobs/mixed');
  await page.getByRole('searchbox').fill('no such company');
  await expect(page.getByRole('heading', { name: 'No matches just yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.locator('article')).toHaveCount(2);
});
test('shows stale data, posting dates, original apply link, and failed refresh', async ({ page }) => {
  const old = '2020-01-01T00:00:00.000Z';
  await mockFeed(page, [{ ...job('posted', 'Software Engineer', ['regular']), firstSeenAt: old, postedAt: old, applyUrl: 'https://example.com/apply' }], 'failed', old);
  await page.goto('/');
  await expect(page.getByText(/Stale data/)).toBeVisible();
  await expect(page.getByText(/Showing the last good feed/)).toBeVisible();
  await expect(page.locator('article').getByText(/^Posted /)).toHaveCount(0);
  await expect(page.getByText('Newly found', { exact: true })).toHaveCount(0);
  await expect(page.locator('article')).toHaveCount(0);
});
test('distinguishes successful empty results, loading, and network failure', async ({ page }) => {
  await mockFeed(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'No recent roles found' })).toBeVisible();
  await page.unroute('**/data/*/jobs.json?*');
  await page.route('**/data/*/jobs.json?*', async route => { await new Promise(resolve => setTimeout(resolve, 300)); await route.fulfill({ status: 503, body: '' }); });
  await page.reload();
  await expect(page.getByRole('heading', { name: /^Checking the board/ })).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('could not be loaded');
});
test('reads a fresh response on refresh without navigating or changing code', async ({ page }) => {
  await mockFeed(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Refresh feed' })).toBeEnabled();
  await expect(page.locator('article')).toHaveCount(0);
  await page.unroute('**/data/*/jobs.json?*');
  await page.unroute('**/data/revision{,?*}');
  await page.route('**/data/revision{,?*}', route => route.fulfill({ json: { object: { sha: 'b'.repeat(40) } } }));
  await page.route('**/data/*/jobs.json?*', route => route.fulfill({ json: { schemaVersion: 1, source: 'eight5', lastSuccessfulRefreshAt: now, jobs: [job('fresh', 'Graduate Software Engineer', ['graduate'])] } }));
  const snapshot = page.waitForRequest(request => request.url().includes(`/data/${'b'.repeat(40)}/jobs.json`));
  await page.getByRole('button', { name: 'Refresh feed' }).click();
  await snapshot;
  await expect(page.locator('article')).toHaveCount(1);
});

test('invalid or rate-limited revision lookup preserves previously loaded results', async ({ page }) => {
  await mockFeed(page, [job('retained', 'Software Engineer', ['regular'])]);
  await page.goto('/');
  await expect(page.locator('article')).toHaveCount(1);
  await page.unroute('**/data/revision{,?*}');
  await page.route('**/data/revision{,?*}', route => route.fulfill({ status: 403, json: { message: 'Rate limit' } }));
  await page.getByRole('button', { name: 'Refresh feed' }).click();
  await expect(page.getByRole('alert')).toContainText('Previously loaded results remain');
  await expect(page.locator('article')).toHaveCount(1);
});
