import type {MetadataRoute} from 'next';
import {siteUrl} from '../lib/site-url';
import {webRelease,webReleases} from '../lib/editorial/web-public';
import {publishedIssues} from '../lib/publications/catalog';

export const dynamic='force-dynamic';

export default async function sitemap():Promise<MetadataRoute.Sitemap>{
 const base=siteUrl();
 const staticRoutes:MetadataRoute.Sitemap=[
  {url:base+'/',changeFrequency:'daily',priority:1},
  {url:base+'/issues',changeFrequency:'daily',priority:0.9},
  {url:base+'/about',changeFrequency:'monthly',priority:0.6},
  {url:base+'/disclaimer',changeFrequency:'yearly',priority:0.3},
  {url:base+'/privacy',changeFrequency:'yearly',priority:0.3},
  {url:base+'/terms',changeFrequency:'yearly',priority:0.3},
 ];
 const [liveIndex,bundled]=await Promise.all([webReleases(),Promise.resolve(publishedIssues())]);
 const dates=[...new Set([...liveIndex.map(r=>r.issueDate),...bundled.map(r=>r.editions[0].issueDate)])].sort().reverse().slice(0,60);
 const issueRoutes:MetadataRoute.Sitemap=dates.map((date,index)=>({
  url:`${base}/issues/${date}`,
  lastModified:date,
  changeFrequency:index===0?'daily':'monthly',
  priority:index===0?0.9:0.7,
 }));
 // Include individual story URLs for the 10 most recent issues for rich search indexing.
 const recent=await Promise.all(dates.slice(0,10).map(async date=>{
  const live=await webRelease(date);
  const issue=live?.editions[0]??bundled.find(b=>b.editions[0].issueDate===date)?.editions[0];
  return issue?{date,articles:issue.articles}:null;
 }));
 const storyRoutes:MetadataRoute.Sitemap=recent.flatMap(entry=>entry?entry.articles.map(article=>({
  url:`${base}/issues/${entry.date}/stories/${encodeURIComponent(article.storyId)}`,
  lastModified:entry.date,
  changeFrequency:'monthly' as const,
  priority:0.65,
 })):[]);
 return [...staticRoutes,...issueRoutes,...storyRoutes];
}
