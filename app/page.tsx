import type {Metadata} from 'next';
import {Reader} from '../components/Reader';
import {SiteFooter} from '../components/SiteFooter';
import {editionOf,editions} from '../config/editions';
import {getIssue,rawIssue} from '../lib/db/issues';
import {pageMember} from '../lib/auth/server';
import {taipeiDate} from '../lib/content/metrics';
import {articleOgImage} from '../lib/site-url';

export const dynamic='force-dynamic';

export async function generateMetadata({searchParams}:{searchParams:Promise<{edition?:string}>}):Promise<Metadata>{
 const edition=editionOf((await searchParams).edition);
 const issue=await rawIssue(edition);
 if(!issue||issue.isDemo||issue.reviewCopy)return {};
 const lead=issue.articles[0],ogImage=lead?articleOgImage(lead,issue.issueDate):null;
 const description=`${issue.issueDate} 期（${editions[edition].label} ${issue.targetCefr}）：`+issue.articles.map(a=>a.headline).join(' · ').slice(0,130);
 return {
  title:{absolute:`Daily Digest ${issue.issueDate} · ${editions[edition].label}`},
  description,
  openGraph:{
   title:`Daily Digest ${issue.issueDate} · ${editions[edition].label}`,
   description,
   type:'website',
   ...(ogImage?{images:[ogImage]}:{}),
  },
  twitter:{
   card:'summary_large_image',
   title:`Daily Digest ${issue.issueDate} · ${editions[edition].label}`,
   description,
   ...(ogImage?{images:[ogImage.url]}:{}),
  },
 };
}

export default async function Home({searchParams}:{searchParams:Promise<{edition?:string}>}){
 const {scope}=await pageMember();
 const issue=await getIssue(editionOf((await searchParams).edition));
 return issue?<Reader issue={issue} scope={scope} currentDate={taipeiDate()}/>:
  <main className="panel"><h1><span className="site-wordmark">Daily Digest</span></h1><p>新一期正在準備中，請稍後再來閱讀。</p><SiteFooter/></main>;
}
