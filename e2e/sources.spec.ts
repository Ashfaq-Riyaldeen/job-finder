import {test,expect} from '@playwright/test';
import {emptyFeed} from '../shared/feed.mjs';
import {STREAMS,BASE_STREAMS} from '../shared/sources.mjs';
import {reconcileSources} from '../collector/multi-pipeline.mjs';
const stamp='2026-12-11T10:00:00Z';
const states=()=>Object.fromEntries(Object.keys(STREAMS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));

test('shows Rooster publication time and original link with its source filter',async({page})=>{
 await page.clock.install({time:new Date(stamp)});const results:any=states();
 results['rooster/technology'].items=[{title:'Junior Software Engineer',company:'Synthetic Rooster',location:'Colombo',employmentType:'full-time',sriLankaEligible:true,postedAt:'2026-12-11T12:00:00+05:30',listingUrl:'https://rooster.jobs/jobs/42'}];
 const data=reconcileSources(emptyFeed(),{},results,stamp);
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'c'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:data.feed}));await page.route('**/data/*/status.json?*',r=>r.fulfill({json:data.status}));
 await page.goto('/');await page.getByRole('combobox',{name:'Job source',exact:true}).selectOption('rooster');
 await expect(page.locator('article')).toHaveCount(1);
 await expect(page.locator('article').getByText(/^Listed /)).toContainText('12:00');
 const link=page.getByRole('link',{name:'View post',exact:true});await expect(link).toHaveAttribute('href','https://rooster.jobs/jobs/42');await expect(link).toHaveAttribute('rel','noopener noreferrer');
 await expect(page.getByRole('link',{name:'Apply',exact:true})).toHaveCount(0);
 await page.getByRole('combobox',{name:'Listing date'}).selectOption('1');await expect(page.locator('article')).toHaveCount(0);
});
test('combines source, category, date and search filters with cross-source provenance',async({page})=>{
 await page.clock.install({time:new Date(stamp)});const results:any=states();
 results['lever/rws'].items=[{title:'Associate Software Engineer',company:'Synthetic ATS',location:'Colombo',postedAt:stamp,listingUrl:'https://jobs.lever.co/rws/test-job'}];
 results['jobeka/technology'].items=[{title:'Associate Software Engineer',company:'Synthetic ATS',location:'Colombo',postedAt:stamp,listingUrl:'https://jobeka.lk/jobs/associate-software-engineer-42',applyUrl:'https://jobs.lever.co/rws/test-job'}];
 results['itpro/ai-and-data'].items=[{title:'Junior Data Analyst',company:'Synthetic data',postedAt:stamp,listingUrl:'https://itpro.lk/job/42/test/'}];
 const data=reconcileSources(emptyFeed(),{},results,stamp);
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'a'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:data.feed}));await page.route('**/data/*/status.json?*',r=>r.fulfill({json:data.status}));
 await page.goto('/');await expect(page.locator('article')).toHaveCount(2);
 await page.getByRole('combobox',{name:'Job source',exact:true}).selectOption('jobeka');await expect(page.locator('article')).toHaveCount(1);
 await expect(page.locator('article').getByText('Lever',{exact:true})).toBeVisible();await expect(page.locator('article').getByText('JobEka',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Associate',exact:true}).click();await page.getByRole('combobox',{name:'Listing date'}).selectOption('0');await page.getByRole('searchbox').fill('Synthetic ATS');await expect(page.locator('article')).toHaveCount(1);
 await page.getByRole('button',{name:/^ML, AI/}).click();await expect(page.locator('article')).toHaveCount(0);
 await page.getByRole('button',{name:'Clear filters',exact:true}).click();await expect(page.getByRole('combobox',{name:'Job source',exact:true})).toHaveValue('all');await expect(page.locator('article')).toHaveCount(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test('reads the previous status format and labels added sources awaiting first refresh',async({page})=>{
 await page.clock.install({time:new Date(stamp)});const data=reconcileSources(emptyFeed(),{},states(),stamp);
 for(const key of Object.keys(data.status.streams))if(!BASE_STREAMS.includes(key))delete data.status.streams[key];
 for(const key of Object.keys(data.status.providers))if(!['eight5','itpro','topjobs','rooster'].includes(key))delete data.status.providers[key];
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'b'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:data.feed}));await page.route('**/data/*/status.json?*',r=>r.fulfill({json:data.status}));
 await page.goto('/');await expect(page.getByRole('alert')).toHaveCount(0);await page.locator('details.source-health summary').click();
 const jobeka=page.locator('.source-health > div').filter({has:page.getByText('JobEka',{exact:true})});await expect(jobeka).toContainText('Awaiting first refresh.');
 await expect(page.getByText('JobsNet: pending',{exact:true})).toHaveCount(0);await expect(page.getByRole('combobox',{name:'Job source',exact:true}).locator('option[value=jobsnet]')).toHaveCount(0);
});

test('shows verified JobNest and Sysco cards and hides blocked and retired sources',async({page})=>{
 await page.clock.install({time:new Date(stamp)});const results:any=states();
 results['jobnest/technology'].items=[{title:'Mobile App Developer',company:'Synthetic JobNest',location:'Colombo, Sri Lanka',postedOn:'2026-12-11',listingUrl:'https://www.jobnest.lk/vacancy.php?vacancy_id=42'}];
 results['workday/sysco'].items=[{title:'Software Engineer',company:'Sysco LABS',location:'Colombo, Sri Lanka',postedOn:'2026-12-11',listingUrl:'https://wd5.myworkdaysite.com/recruiting/sysco/syscocareers/job/Sri-Lanka/Software-Engineer_R42'}];
 const data=reconcileSources(emptyFeed(),{},results,stamp);
 await page.route('**/data/revision{,?*}',r=>r.fulfill({json:{object:{sha:'d'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',r=>r.fulfill({json:data.feed}));await page.route('**/data/*/status.json?*',r=>r.fulfill({json:data.status}));
 await page.goto('/');const source=page.getByRole('combobox',{name:'Job source',exact:true});
 for(const value of ['xpressjobs','ashby','careers360','jobber','jobsnet'])await expect(source.locator(`option[value=${value}]`)).toHaveCount(0);
 for(const [value,title,url]of [['jobnest','Mobile App Developer','https://www.jobnest.lk/vacancy.php?vacancy_id=42'],['workday','Software Engineer','https://wd5.myworkdaysite.com/recruiting/sysco/syscocareers/job/Sri-Lanka/Software-Engineer_R42']]){
  await source.selectOption(value);await expect(page.locator('article')).toHaveCount(1);await expect(page.getByRole('heading',{name:title,exact:true})).toBeVisible();
  await expect(page.getByRole('link',{name:'View post',exact:true})).toHaveAttribute('href',url);
 }
 await expect(page.getByRole('alert')).toHaveCount(0);
 await expect(page.locator('.hero-meta')).toContainText('Target updates by 9 a.m. and 4 p.m.');
 await page.locator('details.source-health summary').click();
 const lseg=page.getByRole('link',{name:'LSEG careers',exact:true});
 await expect(lseg).toHaveAttribute('href','https://lseg.wd3.myworkdayjobs.com/Careers?locationCountry=db69e062446c11de98360015c5e6daf6');
 await expect(lseg).toHaveAttribute('target','_blank');await expect(lseg).toHaveAttribute('rel','noopener noreferrer');
 await expect(lseg.locator('..')).toContainText('Automatic import unavailable.');
 await expect(page.locator('.source-health')).not.toContainText('lseg: success');
});
