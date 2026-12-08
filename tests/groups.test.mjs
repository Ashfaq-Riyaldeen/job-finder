import {it,expect} from 'vitest';
import {categoryLevels, SOURCE_GROUPS} from '../shared/categories.mjs';
import {reconcileGroups} from '../collector/grouped-pipeline.mjs';
import {emptyFeed,validateFeed,validateStatus} from '../shared/feed.mjs';
const now='2026-12-07T10:00:00.000Z';
const item=(id,title)=>({listingUrl:`https://eight5.lk/jobs/${id}`,title,company:'Synthetic',postedAt:now});
const good=items=>({outcome:'success',complete:true,items});
it('includes software and web developers but excludes their senior and intern variants',()=>{
 for(const title of ['Software Developer','Web Developer','Junior Web Developer'])expect(categoryLevels(title)).not.toEqual([]);
 for(const title of ['Senior Web Developer','Software Developer Intern','Lead Web Developer'])expect(categoryLevels(title)).toEqual([]);
});
it.each([['Full Stack Developer','engineering'],['Frontend Developer','engineering'],['Associate Consultant - Azure Kubernetes','devops_cloud'],['Web & System Administrator','devops_cloud'],['SRE','devops_cloud'],['Data Analyst','ai_data'],['BI Engineer','ai_data'],['Forward Deployed AI Engineer','ai_data'],['SOC Analyst','security'],['Cybersecurity Detection Engineer','security']])('includes %s',(title,group)=>expect(categoryLevels(title,'',group).length).toBeGreaterThan(0));
it.each(['Senior Cloud Engineer (Azure / AWS)','Sr. DevOps Engineer','Technical Lead - AI','Associate Technical Lead','Data Science Lecturer','Cloud Sales Engineer','Security Guard','Intern SOC Analyst','Staff AI Engineer','Principal Data Engineer','Cloud Architect','Security Manager'])('rejects %s',title=>{for(const group of new Set(Object.values(SOURCE_GROUPS)))expect(categoryLevels(title,'',group)).toEqual([]);});
it('preserves mixed non-senior roles and vetoes structured seniority/internship',()=>{
 expect(categoryLevels('Senior AI/ML Developer','','ai_data')).toEqual([]);
 expect(categoryLevels('DevOps Engineer / Senior DevOps Engineer','','devops_cloud','Senior')).toEqual(['regular']);
 expect(categoryLevels('Systems Engineer','','devops_cloud','Senior (5+ yrs)')).toEqual([]);
 expect(categoryLevels('AI Engineer','Internship','ai_data')).toEqual([]);
});
it('deduplicates category memberships and retains failed-category results',()=>{
 const results=Object.fromEntries(Object.keys(SOURCE_GROUPS).map(c=>[c,good([])]));
 results.devops=good([item('cloud','Cloud Engineer')]);results.cloud=good([item('cloud','Cloud Engineer')]);
 const a=reconcileGroups(emptyFeed(),{},results,now);
 expect(a.feed.jobs).toHaveLength(1);expect(a.feed.jobs[0].sourceCategories).toEqual(['devops','cloud']);validateFeed(a.feed);validateStatus(a.status);
 const next={...results,devops:good([]),cloud:{complete:false}};
 const b=reconcileGroups(a.feed,a.ledger,next,'2026-12-07T11:00:00.000Z',a.status);
 expect(b.status.outcome).toBe('partial');expect(b.feed.jobs[0].sourceCategories).toEqual(['cloud']);expect(b.feed.jobs[0].firstSeenAt).toBe(now);expect(b.status.categories.cloud.lastSuccessfulRefreshAt).toBe(now);
 expect(reconcileGroups(b.feed,b.ledger,{},now,b.status).writeFeed).toBe(false);
 const expired=reconcileGroups(a.feed,a.ledger,next,'2026-12-14T11:00:00.000Z',a.status);expect(expired.feed.jobs).toEqual([]);
});
it('migrates v1 membership and filters current disqualifying observations',()=>{
 const previous={...emptyFeed(),lastSuccessfulRefreshAt:now,jobs:[{...item('one','Software Engineer'),id:'https://eight5.lk/jobs/one',firstSeenAt:now,levels:['regular']}]};
 const next=reconcileGroups(previous,{}, {cloud:good([])},now);
 expect(next.feed.jobs[0].groups).toEqual(['engineering']);expect(next.feed.jobs[0].firstSeenAt).toBe(now);expect(next.feed.lastSuccessfulRefreshAt).toBe(null);
 const changed=reconcileGroups(previous,{}, {software_engineering:good([item('one','Senior Software Engineer')]),cloud:good([])},now);
 expect(changed.feed.jobs).toEqual([]);
});
