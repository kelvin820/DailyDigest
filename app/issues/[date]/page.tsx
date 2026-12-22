import type {Metadata} from 'next';
import {notFound} from 'next/navigation';
import {Reader} from '../../../components/Reader';
import {editionOf,editions} from '../../../config/editions';
import {getIssue,rawIssue} from '../../../lib/db/issues';
import {pageMember} from '../../../lib/auth/server';
import {dateAccess,issuePageAccess} from '../../../lib/reader/access';
import {taipeiDate,validDate} from '../../../lib/content/metrics';
import {articleOgImage} from '../../../lib/site-url';

export const dynamic='force-dynamic';

export async function generateMetadata({params,searchParams}:{params:Promise<{date:string}>;searchParams:Promise<{edition?:string}>}):Promise<Metadata>{
 const {date}=await params,edition=editionOf((await searchParams).edition);
 if(!validDate(date))return {title:'找不到期刊'};
 if(!(await dateAccess(date)))return {title:`${date} 期`,description:`Daily Digest ${date} 期英文分級新聞。`};
 const issue=await rawIssue(edition,date);
 if(!issue)return {title:`${date} 期`};
 const lead=issue.articles[0],ogImage=!issue.isDemo&&!issue.reviewCopy&&lead?articleOgImage(lead,issue.issueDate):null;
 const title=`${date} 期（${editions[edition].label}）`;
 const description=issue.articles.map(a=>a.headline).join(' · ').slice(0,155);
 return {
  title,
  description,
  alternates:{canonical:`/issues/${date}?edition=${edition}`},
  openGraph:{
   title,
   description,
   type:'website',
   ...(ogImage?{images:[ogImage]}:{}),
  },
  twitter:{
   card:'summary_large_image',
   title,
   description,
   ...(ogImage?{images:[ogImage.url]}:{}),
  },
 };
}

export default async function Issue({params,searchParams}:{params:Promise<{date:string}>;searchParams:Promise<{edition?:string}>}){
 const {date}=await params;if(!validDate(date))notFound();await issuePageAccess(date);
 const {scope}=await pageMember(),p=await getIssue(editionOf((await searchParams).edition),date);
 if(!p)notFound();return <Reader issue={p} scope={scope} currentDate={taipeiDate()}/>;
}
