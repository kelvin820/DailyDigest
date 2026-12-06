import {z} from 'zod';
import {createHash} from 'node:crypto';
import {json,apiError} from '../../../../lib/api';
import {requireIssueAccess} from '../../../../lib/reader/access';
import {weeklyVocabularyKey,type WeeklyVocabularyJob} from '../../../../lib/editorial/weekly-vocabulary';
import {documentStore,serviceDatabase,databaseConfigured} from '../../../../lib/editorial/web-store';
import {readingMode} from '../../../../lib/reader/mode.mjs';
const query=z.object({date:z.iso.date(),edition:z.enum(['elementary','junior','senior'])});
export async function GET(request:Request,{params}:{params:Promise<{date:string}>}){
 const input=query.safeParse({...await params,edition:new URL(request.url).searchParams.get('edition')});
 if(!input.success||new Date(input.data.date+'T12:00:00Z').getUTCDay()!==0)return json({error:'INVALID_WEEKLY_QUERY'},400);
 if(readingMode()!=='public'||!databaseConfigured())return json({error:'NOT_FOUND'},404);
 try{
  const {date,edition}=input.data,job=await documentStore().get<WeeklyVocabularyJob>(weeklyVocabularyKey(date)),file=job?.files[edition];
  if(job?.status!=='ready'||!file)return json({error:'NOT_FOUND'},404);
  for(const issueDate of job.snapshot.editions[edition].dates)await requireIssueAccess(issueDate);
  if(file.path!==`weekly-vocabulary/${date}/${job.fingerprint}/${edition}-${file.sha256}.pdf`)throw Error('WEEKLY_FILE_INVALID');
  const {data,error}=await serviceDatabase().storage.from('issue-files').download(file.path);if(error||!data)throw Error('WEEKLY_FILE_UNAVAILABLE');
  const bytes=Buffer.from(await data.arrayBuffer());if(createHash('sha256').update(bytes).digest('hex')!==file.sha256)throw Error('WEEKLY_FILE_INVALID');
  return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="DD_week_${date}_${edition}_vocabulary.pdf"`,'Cache-Control':'private, no-store'}});
 }catch(error){if(error instanceof Error&&['LOGIN_REQUIRED','MEMBERSHIP_REQUIRED'].includes(error.message))return apiError(error);return json({error:'WEEKLY_UNAVAILABLE',message:'生詞表暫時無法下載，請稍後再試。'},503);}
}
