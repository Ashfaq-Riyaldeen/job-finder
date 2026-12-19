import {test,expect} from '@playwright/test';
import {emptyFeed} from '../shared/feed.mjs';
import {STREAMS} from '../shared/sources.mjs';
import {reconcileSources} from '../collector/multi-pipeline.mjs';
const stamp='2026-12-20T03:30:00.000Z';
function snapshot(includeJob=false){
 const results:any=Object.fromEntries(Object.keys(STREAMS).map(key=>[key,{outcome:'success',complete:true,items:[]}]));
 if(includeJob)results['rooster/technology'].items=[{title:'Software Engineer',company:'Synthetic auto refresh',location:'Colombo',postedAt:stamp,listingUrl:'https://rooster.jobs/jobs/42'}];
 const next=reconcileSources(emptyFeed(),{},results,stamp);
 next.status.refreshRun={trigger:'vercel',targetAt:stamp,executionId:'schx_test',startedAt:'2026-12-20T02:50:00.000Z',completedAt:stamp,runId:'42'};
 return next;
}
test('loads a published revision automatically without resetting filters',async({page})=>{
 await page.clock.install({time:new Date(stamp)});let newer=false,checks=0;
 const first=snapshot(),second=snapshot(true);
 await page.route('**/data/revision{,?*}',route=>{checks++;return route.fulfill({json:{object:{sha:(newer?'b':'a').repeat(40)}}});});
 await page.route('**/data/*/jobs.json?*',route=>route.fulfill({json:newer?second.feed:first.feed}));
 await page.route('**/data/*/status.json?*',route=>route.fulfill({json:newer?second.status:first.status}));
 await page.goto('/');await expect(page.locator('article.job')).toHaveCount(0);
 await page.getByRole('combobox',{name:'Job source',exact:true}).selectOption('rooster');
 await page.getByRole('searchbox').fill('Synthetic');newer=true;
 await page.clock.fastForward(300010);
 await expect(page.locator('article.job')).toHaveCount(1);expect(checks).toBe(2);
 await expect(page.getByRole('searchbox')).toHaveValue('Synthetic');await expect(page.getByRole('combobox',{name:'Job source',exact:true})).toHaveValue('rooster');
});
test('pauses hidden polling and checks once on focus without reloading an unchanged snapshot',async({page})=>{
 await page.clock.install({time:new Date(stamp)});let checks=0,files=0;const data=snapshot(true);
 await page.route('**/data/revision{,?*}',route=>{checks++;return route.fulfill({json:{object:{sha:'a'.repeat(40)}}});});
 await page.route('**/data/*/jobs.json?*',route=>{files++;return route.fulfill({json:data.feed});});
 await page.route('**/data/*/status.json?*',route=>route.fulfill({json:data.status}));
 await page.goto('/');await expect(page.locator('article.job')).toHaveCount(1);
 await page.evaluate(()=>Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'}));
 await page.clock.fastForward(600010);expect(checks).toBe(1);
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'visible'});document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new Event('focus'));});
 await expect.poll(()=>checks).toBe(2);expect(files).toBe(1);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));expect(checks).toBe(2);
});
test('retains results on a failed poll and honors Retry-After before recovery',async({page})=>{
 await page.clock.install({time:new Date(stamp)});let checks=0,limited=false;const data=snapshot(true);
 await page.route('**/data/revision{,?*}',route=>{checks++;return limited?route.fulfill({status:429,headers:{'Retry-After':'600'},json:{message:'Unavailable'}}):route.fulfill({json:{object:{sha:'a'.repeat(40)}}});});
 await page.route('**/data/*/jobs.json?*',route=>route.fulfill({json:data.feed}));await page.route('**/data/*/status.json?*',route=>route.fulfill({json:data.status}));
 await page.goto('/');await expect(page.locator('article.job')).toHaveCount(1);limited=true;
 await page.clock.fastForward(300010);await expect(page.getByRole('alert')).toContainText('Previously loaded results remain');expect(checks).toBe(2);
 await page.getByRole('button',{name:'Refresh feed'}).click();expect(checks).toBe(2);
 await page.clock.fastForward(540000);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));expect(checks).toBe(2);
 limited=false;await page.clock.fastForward(60010);await expect(page.getByRole('alert')).toHaveCount(0);expect(checks).toBe(3);await expect(page.locator('article.job')).toHaveCount(1);
});
test('shows overdue status for a missed slot and accepts publication before its intended target',async({page})=>{
 await page.clock.install({time:new Date(stamp)});const data=snapshot(true);
 data.status.lastAttemptAt='2026-12-20T03:15:00.000Z';data.status.refreshRun.completedAt=data.status.lastAttemptAt;
 await page.route('**/data/revision{,?*}',route=>route.fulfill({json:{object:{sha:'a'.repeat(40)}}}));
 await page.route('**/data/*/jobs.json?*',route=>route.fulfill({json:data.feed}));await page.route('**/data/*/status.json?*',route=>route.fulfill({json:data.status}));
 await page.goto('/');await expect(page.locator('article.job')).toHaveCount(1);await expect(page.locator('.schedule-health')).toHaveCount(0);
 await page.clock.fastForward(7*3600000);await expect(page.locator('.schedule-health')).toContainText('Scheduled update overdue');
});

test('coalesces manual checks with a pending poll and retains the prior pair until both files validate',async({page})=>{
 await page.clock.install({time:new Date(stamp)});let checks=0,newer=false,release!:()=>void;const gate=new Promise<void>(resolve=>{release=resolve;});
 const first=snapshot(true),second=snapshot();
 await page.route('**/data/revision{,?*}',route=>{checks++;return route.fulfill({json:{object:{sha:(newer?'b':'a').repeat(40)}}});});
 await page.route('**/data/*/jobs.json?*',async route=>{if(newer)await gate;return route.fulfill({json:newer?second.feed:first.feed});});
 await page.route('**/data/*/status.json?*',route=>route.fulfill({json:newer?second.status:first.status}));
 await page.goto('/');await expect(page.locator('article.job')).toHaveCount(1);newer=true;
 await page.clock.fastForward(300010);await expect.poll(()=>checks).toBe(2);
 await page.getByRole('button',{name:'Refresh feed'}).click();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 expect(checks).toBe(2);await expect(page.locator('article.job')).toHaveCount(1);
 release();await expect(page.locator('article.job')).toHaveCount(0);expect(checks).toBe(2);
});
