import 'server-only';
import {unstable_cache} from 'next/cache';
import type {Edition} from '../../config/editions';
import {listIssues,rawIssue} from '../db/issues';
import {dateAccess} from './access';
import {readingMode} from './mode.mjs';
import {databaseConfiguration} from '../editorial/web-store';
import type {StorySummary} from './learning';

// Only requested after local activity establishes an interest. The reader receives
// titles/category/links, never all historical bodies, images or private job data.
const cachedLibrary=unstable_cache(async(before:string,edition:Edition)=>{
  const dates=(await listIssues()).map(i=>i.issue_date).filter(d=>d<before).slice(0,14);
  const stories:StorySummary[]=[];
  for(let offset=0;offset<dates.length;offset+=4){
    const issues=await Promise.all(dates.slice(offset,offset+4).map(d=>rawIssue(edition,d)));
    for(const issue of issues)if(issue&&!issue.reviewCopy&&!issue.isDemo)for(const a of issue.articles)
      stories.push({issueDate:issue.issueDate,storyId:a.storyId,headline:a.headline,category:a.category});
  }
  return stories;
},['dayday-reader-library-v1',databaseConfiguration().url||'unconfigured',readingMode()],{revalidate:60,tags:['dayday-public-releases']});
export async function readerLibrary(before:string,edition:Edition){
  // Membership mode is private; never put membership reads into this public cache.
  if(readingMode()!=='public')return [];
  const stories=await cachedLibrary(before,edition),allowed=new Map(await Promise.all([...new Set(stories.map(s=>s.issueDate))].map(async date=>[date,await dateAccess(date)] as const)));
  return stories.filter(s=>allowed.get(s.issueDate));
}
