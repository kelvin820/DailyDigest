import {Reader} from '../components/Reader';
import {SiteFooter} from '../components/SiteFooter';
import {editionOf} from '../config/editions';
import {getIssue} from '../lib/db/issues';
import {pageMember} from '../lib/auth/server';
import {taipeiDate} from '../lib/content/metrics';
export const dynamic='force-dynamic';
export default async function Home({searchParams}:{searchParams:Promise<{edition?:string}>}){
 const {scope}=await pageMember();
 const issue=await getIssue(editionOf((await searchParams).edition));
 return issue?<Reader issue={issue} scope={scope} currentDate={taipeiDate()}/>:
  <main className="panel"><h1><span className="site-wordmark">Daily Digest</span></h1><p>新一期正在準備中，請稍後再來閱讀。</p><SiteFooter/></main>;
}
