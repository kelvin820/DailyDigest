import {notFound} from 'next/navigation';
import {Reader} from '../../../../../components/Reader';
import {editionOf} from '../../../../../config/editions';
import {getIssue} from '../../../../../lib/db/issues';
import {pageMember} from '../../../../../lib/auth/server';
import {issuePageAccess} from '../../../../../lib/reader/access';
import {taipeiDate,validDate} from '../../../../../lib/content/metrics';
export const dynamic='force-dynamic';
export default async function Story({params,searchParams}:{params:Promise<{date:string;storyId:string}>;searchParams:Promise<{edition?:string}>}){
 const {date,storyId}=await params;if(!validDate(date))notFound();await issuePageAccess(date);
 const {scope}=await pageMember(),p=await getIssue(editionOf((await searchParams).edition),date);
 if(!p||!p.articles.some(a=>a.storyId===storyId))notFound();
 return <Reader issue={p} scope={scope} currentDate={taipeiDate()} storyId={storyId}/>;
}
