import {z} from 'zod';
import {json} from '../../../../../lib/api';
import {accountsEnabled} from '../../../../../lib/auth/config';
import {getIssue} from '../../../../../lib/db/issues';
import {documentStore} from '../../../../../lib/editorial/web-store';
import {getEditionGlossary} from '../../../../../lib/reader/word-glossary';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const querySchema=z.object({
 date:z.iso.date(),
 edition:z.enum(['elementary','junior','senior']),
}).strict();

export async function GET(request:Request,{params}:{params:Promise<{date:string}>}){
 try{
  const url=new URL(request.url);
  const parsed=querySchema.safeParse({
   ...(await params),
   edition:url.searchParams.get('edition'),
  });
  if(!parsed.success)return json({error:'INVALID_GLOSSARY_QUERY'},400);
  const {date,edition}=parsed.data;
  const issue=await getIssue(edition,date);
  if(!issue||issue.isDemo||issue.reviewCopy)return json({error:'NOT_FOUND'},404);
  const doc=await getEditionGlossary(documentStore(),date,edition);
  const ready=!!doc&&Object.keys(doc.articles).length>0;
  const cacheControl=accountsEnabled()
   ?(ready?'private, max-age=3600':'private, max-age=60')
   :(ready?'public, max-age=3600, s-maxage=86400, stale-while-revalidate=600':'public, max-age=60, s-maxage=60');
  return new Response(JSON.stringify({status:ready?'ready':'empty',articles:doc?.articles??{}}),{
   headers:{'Content-Type':'application/json','Cache-Control':cacheControl},
  });
 }catch(error){
  const code=error instanceof Error?error.message:'';
  if(code==='LOGIN_REQUIRED')return json({error:'LOGIN_REQUIRED'},401);
  if(code==='MEMBERSHIP_REQUIRED')return json({error:'MEMBERSHIP_REQUIRED'},403);
  return json({error:'GLOSSARY_UNAVAILABLE'},503);
 }
}
