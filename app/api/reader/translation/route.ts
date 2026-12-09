import {z} from 'zod';
import {json,apiError,checkOrigin} from '../../../../lib/api';
import {getIssue} from '../../../../lib/db/issues';
import {documentStore} from '../../../../lib/editorial/web-store';
import {translateArticle} from '../../../../lib/reader/translation';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const requestSchema=z.object({date:z.iso.date(),edition:z.enum(['elementary','junior','senior']),storyId:z.string().min(1).max(160)}).strict();
export async function POST(request:Request){try{
 checkOrigin(request);const text=await request.text();if(text.length>1000)return json({error:'INVALID_REQUEST'},400);
 const input=requestSchema.parse(JSON.parse(text)),issue=await getIssue(input.edition,input.date);
 const article=!issue?.isDemo&&!issue?.reviewCopy?issue?.articles.find(a=>a.storyId===input.storyId):null;
 if(!article)return json({error:'NOT_FOUND'},404);
 const result=await translateArticle(documentStore(),article);return json(result,result.status==='pending'?202:200);
}catch(error){return apiError(error);}}
