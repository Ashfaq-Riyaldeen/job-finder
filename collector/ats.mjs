import { boardFor } from '../shared/boards.mjs';
import { groupsFor, cleanListing } from '../shared/sources.mjs';
import { clean,check,sourceDate,localLocation,candidate,success,createExpandedTransport } from './expanded-common.mjs';
export async function collectAts(board,{request=createExpandedTransport(),now=Date.now()}={}){
 check(boardFor(board.source,board.id));const items=[],ids=new Set();
 function add(item,id){check(id&&!ids.has(String(id)),'pagination');ids.add(String(id));if(candidate(item,now))items.push(item);}
 if(board.source==='lever'){
  for(let page=0;page<20;page++){
   const rows=await request.json(`https://api.lever.co/v0/postings/${board.id}?mode=json&skip=${page*100}&limit=100`);check(Array.isArray(rows));
   for(const row of rows){check(row.id&&typeof row.text==='string');if(!groupsFor({title:row.text,employmentType:row.categories?.commitment||''}).length)continue;
    add({title:clean(row.text),company:board.label,listingUrl:cleanListing(row.hostedUrl),...(row.applyUrl?{applyUrl:row.applyUrl}:{}),location:clean(row.categories?.location),employmentType:clean(row.categories?.commitment),sriLankaEligible:localLocation(row.categories?.location,row.country),...sourceDate(row.createdAt)},row.id);
   }if(rows.length<100)return success(items);
  }check(false,'pagination');
 }else if(board.source==='greenhouse'){
  const data=await request.json(`https://boards-api.greenhouse.io/v1/boards/${board.id}/jobs`);check(Array.isArray(data.jobs));
  for(const row of data.jobs){check(row.id&&typeof row.title==='string');if(!groupsFor({title:row.title}).length||!localLocation(row.location?.name))continue;
   const date=sourceDate(row.first_published);if(!candidate({title:row.title,sriLankaEligible:true,...date},now))continue;
   const detail=await request.json(`https://boards-api.greenhouse.io/v1/boards/${board.id}/jobs/${row.id}`);check(detail.id===row.id&&clean(detail.title)===clean(row.title));
   add({title:clean(row.title),company:board.label,listingUrl:cleanListing(row.absolute_url),location:clean(row.location?.name),sriLankaEligible:true,...date},row.id);
  }return success(items);
 }else if(board.source==='smartrecruiters'){
  let total;
  for(let page=0;page<10;page++){
   const data=await request.json(`https://api.smartrecruiters.com/v1/companies/${board.id}/postings?country=lk&limit=100&offset=${page*100}`);check(Array.isArray(data.content)&&Number.isInteger(data.totalFound));total??=data.totalFound;
   check(data.totalFound===total,'pagination');
   for(const row of data.content){check(row.id&&typeof row.name==='string');const employmentType=clean(row.typeOfEmployment?.label),seniority=clean(row.experienceLevel?.label);
    if(!groupsFor({title:row.name,employmentType,seniority}).length||!localLocation(row.location?.city,row.location?.country))continue;
    const date=sourceDate(row.releasedDate);if(!candidate({title:row.name,employmentType,seniority,sriLankaEligible:true,...date},now))continue;
    const detail=await request.json(`https://api.smartrecruiters.com/v1/companies/${board.id}/postings/${row.id}`);check(detail.id===row.id&&clean(detail.name)===clean(row.name));if(detail.active===false)continue;
    const listing=detail.postingUrl||`https://jobs.smartrecruiters.com/${board.id}/${row.id}`;
    add({title:clean(row.name),company:board.label,listingUrl:cleanListing(listing),...(detail.applyUrl?{applyUrl:detail.applyUrl}:{}),employmentType,seniority,location:clean(row.location?.fullLocation||row.location?.city),sriLankaEligible:true,...date},row.id);
   }
   if((page+1)*100>=total)return success(items);check(data.content.length>0,'pagination');
  }check(false,'pagination');
 }else if(board.source==='workday'){
  const base=`https://${board.id}.${board.cluster}.myworkdayjobs.com/wday/cxs/${board.id}/${board.site}`;
  const first=await request.json(`${base}/jobs`,{body:{appliedFacets:{},limit:20,offset:0,searchText:''}});check(Array.isArray(first.jobPostings));
  const facets={};let locationFacets=false;function visit(values){for(const facet of values||[]){if(/country|location/i.test(facet.facetParameter||'')){locationFacets=true;const sl=(facet.values||[]).filter(v=>localLocation(v.descriptor));if(sl.length)facets[facet.facetParameter]=sl.map(v=>v.id);}visit(facet.facets);}}
  visit(first.facets);if(locationFacets&&!Object.keys(facets).length)return success([]);let total;
  for(let page=0;page<25;page++){
   const data=await request.json(`${base}/jobs`,{body:{appliedFacets:facets,limit:20,offset:page*20,searchText:locationFacets?'':'Sri Lanka'}});check(Array.isArray(data.jobPostings));total??=data.total;check(Number.isInteger(total));
   for(const row of data.jobPostings){if(!groupsFor({title:row.title}).length)continue;check(/^\/job\/[\w/-]+$/.test(row.externalPath));const detail=await request.json(`${base}${row.externalPath}`),job=detail.jobPostingInfo;check(job&&clean(job.title)===clean(row.title));
    add({title:clean(job.title),company:board.label,listingUrl:cleanListing(`https://${board.id}.${board.cluster}.myworkdayjobs.com/${board.site}${row.externalPath}`),location:clean(job.location),employmentType:clean(job.timeType),sriLankaEligible:localLocation(job.location,job.country?.descriptor),...sourceDate(job.startDate)},job.jobReqId);
   }if((page+1)*20>=total)return success(items);check(data.jobPostings.length,'pagination');
  }check(false,'pagination');
 }check(false);
}
