import {z} from 'zod';
import {json,apiError,checkOrigin} from '../../../../lib/api';
import {getIssue} from '../../../../lib/db/issues';
import {documentStore} from '../../../../lib/editorial/web-store';
import {lookupArticleWord} from '../../../../lib/reader/word-lookup';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=30;

const requestSchema=z.object({
 date:z.iso.date(),
 edition:z.enum(['elementary','junior','senior']),
 storyId:z.string().min(1).max(160),
 word:z.string().trim().min(1).max(60),
}).strict();

export async function POST(request:Request){
 try{
  checkOrigin(request);
  const text=await request.text();
  if(text.length>600)return json({error:'INVALID_REQUEST'},400);
  const input=requestSchema.parse(JSON.parse(text));
  const issue=await getIssue(input.edition,input.date);
  const article=!issue?.isDemo&&!issue?.reviewCopy?issue?.articles.find(a=>a.storyId===input.storyId):null;
  if(!article)return json({error:'NOT_FOUND'},404);
  const result=await lookupArticleWord(documentStore(),article,input.edition,input.word);
  return json(result,result.status==='pending'?202:200);
 }catch(error){
  if(error instanceof Error&&error.message==='WORD_NOT_IN_ARTICLE')return json({error:'WORD_NOT_IN_ARTICLE'},400);
  return apiError(error);
 }
}
