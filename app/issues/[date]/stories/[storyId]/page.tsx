import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {Reader} from '../../../../../components/Reader';
import {editionOf,editions} from '../../../../../config/editions';
import {getIssue,rawIssue} from '../../../../../lib/db/issues';
import {pageMember} from '../../../../../lib/auth/server';
import {dateAccess,issuePageAccess} from '../../../../../lib/reader/access';
import {taipeiDate,validDate} from '../../../../../lib/content/metrics';
import {articleExcerpt,articleOgImage,siteUrl} from '../../../../../lib/site-url';

export const dynamic='force-dynamic';

export async function generateMetadata({params,searchParams}:{params:Promise<{date:string;storyId:string}>;searchParams:Promise<{edition?:string}>}):Promise<Metadata>{
 const {date,storyId}=await params,edition=editionOf((await searchParams).edition);
 if(!validDate(date))return {title:'找不到文章'};
 if(!(await dateAccess(date)))return {title:`${date} 期文章`,description:`Daily Digest ${date} 期分級英文新聞。`};
 const issue=await rawIssue(edition,date);
 const article=issue?.articles.find(a=>a.storyId===storyId);
 if(!issue||!article)return {title:'找不到文章'};
 const title=`${article.headline}（${editions[edition].label}）`;
 const description=articleExcerpt(article,155);
 const ogImage=!issue.isDemo&&!issue.reviewCopy?articleOgImage(article,issue.issueDate):null;
 return {
  title,
  description,
  alternates:{canonical:`/issues/${date}/stories/${encodeURIComponent(storyId)}?edition=${edition}`},
  openGraph:{
   title:article.headline,
   description,
   type:'article',
   publishedTime:issue.publishedAt??`${date}T04:00:00.000Z`,
   ...(ogImage?{images:[ogImage]}:{}),
  },
  twitter:{
   card:'summary_large_image',
   title:article.headline,
   description,
   ...(ogImage?{images:[ogImage.url]}:{}),
  },
 };
}

export default async function Story({params,searchParams}:{params:Promise<{date:string;storyId:string}>;searchParams:Promise<{edition?:string}>}){
 const {date,storyId}=await params;if(!validDate(date))notFound();await issuePageAccess(date);
 const edition=editionOf((await searchParams).edition);
 const {scope}=await pageMember(),p=await getIssue(edition,date);
 const article=p?.articles.find(a=>a.storyId===storyId);
 if(!p||!article)notFound();
 const base=siteUrl(),ogImage=!p.isDemo&&!p.reviewCopy?articleOgImage(article,p.issueDate):null;
 const jsonLd=!p.isDemo&&!p.reviewCopy?{
  '@context':'https://schema.org',
  '@type':'NewsArticle',
  headline:article.headline,
  datePublished:p.publishedAt??`${date}T04:00:00.000Z`,
  inLanguage:'en',
  educationalLevel:p.targetCefr,
  articleSection:article.category,
  description:articleExcerpt(article,200),
  mainEntityOfPage:`${base}/issues/${date}/stories/${encodeURIComponent(storyId)}?edition=${edition}`,
  publisher:{'@type':'Organization',name:'Daily Digest by DayDay',url:base},
  ...(ogImage?{image:[base+ogImage.url]}:{}),
 }:null;
 return <>
  {jsonLd&&<script type="application/ld+json" dangerouslySetInnerHTML={{__html:JSON.stringify(jsonLd).replace(/</g,'\\u003c')}}/>}
  <Reader issue={p} scope={scope} currentDate={taipeiDate()} storyId={storyId}/>
 </>;
}
