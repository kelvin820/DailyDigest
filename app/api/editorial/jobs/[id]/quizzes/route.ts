import {z} from 'zod';
import {json} from '../../../../../../lib/api';
import {requireEditor,editorOrigin} from '../../../../../../lib/editorial/web-auth';
import {requestBody,webError} from '../../../../../../lib/editorial/web-api';
import {documentStore} from '../../../../../../lib/editorial/web-store';
import {editQuiz,learningFingerprint} from '../../../../../../lib/editorial/learning-quizzes';
import {jobKey,saveJob} from '../../../../../../lib/editorial/web-jobs';
import type {WebJob} from '../../../../../../lib/editorial/web-types';
import {questionSchema} from '../../../../../../lib/learning/quiz';
import {startEdition} from '../../../../../../lib/editorial/background';
const base=z.object({edition:z.enum(['elementary','junior','senior']),storyId:z.string().min(1).max(100),expected:z.string().regex(/^[a-f0-9]{64}$/)});
const inputSchema=z.discriminatedUnion('action',[
 base.extend({action:z.literal('save'),index:z.number().int().min(0).max(2),question:questionSchema}).strict(),
 base.extend({action:z.literal('approve')}).strict(),
 base.extend({action:z.literal('regenerate'),index:z.number().int().min(0).max(2),requestId:z.uuid()}).strict(),
 z.object({action:z.literal('retry')}).strict(),
]);
export const runtime='nodejs';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
 editorOrigin(request);await requireEditor();const input=inputSchema.parse(await requestBody(request)),store=documentStore(),id=(await params).id;
 let job:WebJob;
 const current=await store.get<WebJob>(jobKey(id));if(!current)throw Error('NOT_FOUND');
 if(input.action==='retry'){
  if(!current.quizRequest||current.status!=='needs_attention'||current.activeStep||!['MODEL_SCHEMA_INVALID','QUIZ_QUESTION_INVALID','QUIZ_START_FAILED'].includes(current.error??''))throw Error('QUIZ_RETRY_NOT_READY');
  current.quizRequest.startAttempt=current.version+1;current.status='pending';current.error=null;await saveJob(store,current);job=current;
 }else if(input.action==='regenerate'&&current.quizRequest?.id===input.requestId){job=current;}
 else if(input.action==='regenerate'&&current.checkpoints['quiz-question:'+input.requestId]?.status==='success')return json({accepted:false,alreadyCompleted:true,learningFingerprint:learningFingerprint(current)});
 else job=await editQuiz(store,id,{...input,approve:input.action==='approve',...(input.action==='regenerate'?{regenerateId:input.requestId}:{})});
 if(input.action==='regenerate'||input.action==='retry'){
  try{await startEdition(store,id,job.quizRequest!.startAttempt);}catch{
   const failed=await store.get<WebJob>(jobKey(id));
   if(failed?.quizRequest?.id===job.quizRequest!.id&&failed.status==='pending'&&!failed.activeStep&&!failed.lease){failed.status='needs_attention';failed.error='QUIZ_START_FAILED';await saveJob(store,failed);}
   throw Error('QUIZ_START_FAILED');
  }
 }
 return json({accepted:!!job.quizRequest,learningFingerprint:learningFingerprint(job)},job.quizRequest?202:200);
}catch(error){return webError(error);}}
