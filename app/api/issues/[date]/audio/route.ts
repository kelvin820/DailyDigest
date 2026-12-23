import {z} from 'zod';
import {json} from '../../../../../lib/api';
import {accountsEnabled} from '../../../../../lib/auth/config';
import {getIssue} from '../../../../../lib/db/issues';
import {documentStore,serviceDatabase} from '../../../../../lib/editorial/web-store';
import {ensureArticleAudio} from '../../../../../lib/media/tts';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

const querySchema=z.object({
 date:z.iso.date(),
 edition:z.enum(['elementary','junior','senior']),
 storyId:z.string().min(1).max(160),
}).strict();

export async function GET(request:Request,{params}:{params:Promise<{date:string}>}){
 try{
  const url=new URL(request.url);
  const parsed=querySchema.safeParse({
   ...(await params),
   edition:url.searchParams.get('edition'),
   storyId:url.searchParams.get('storyId'),
  });
  if(!parsed.success)return json({error:'INVALID_AUDIO_QUERY'},400);
  const {date,edition,storyId}=parsed.data;
  const issue=await getIssue(edition,date);
  const article=!issue?.isDemo&&!issue?.reviewCopy?issue?.articles.find(a=>a.storyId===storyId):null;
  if(!article)return json({error:'NOT_FOUND'},404);
  const result=await ensureArticleAudio(documentStore(),article,edition);
  if(result.status==='pending'){
   return new Response(JSON.stringify({status:'pending'}),{status:202,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
  }
  const cacheControl=accountsEnabled()?'private, max-age=3600':'public, max-age=86400, s-maxage=86400, stale-while-revalidate=600';
  if(result.bytes){
   return new Response(new Uint8Array(result.bytes),{headers:{'Content-Type':result.contentType,'Content-Length':String(result.bytes.length),'Accept-Ranges':'bytes','Cache-Control':cacheControl,'X-DayDay-Audio-Model':result.model}});
  }
  const {data,error}=await serviceDatabase().storage.from('issue-files').download(result.path);
  if(error||!data)return json({error:'AUDIO_UNAVAILABLE'},503);
  return new Response(data,{headers:{'Content-Type':result.contentType,'Content-Length':String(data.size),'Accept-Ranges':'bytes','Cache-Control':cacheControl,'X-DayDay-Audio-Model':result.model}});
 }catch(error){
  const code=error instanceof Error?error.message:'';
  if(code==='LOGIN_REQUIRED')return json({error:'LOGIN_REQUIRED'},401);
  if(code==='MEMBERSHIP_REQUIRED')return json({error:'MEMBERSHIP_REQUIRED'},403);
  return new Response(JSON.stringify({error:'AUDIO_UNAVAILABLE'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store'}});
 }
}
