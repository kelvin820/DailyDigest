import {startManualPublication} from '../../../../../../lib/editorial/background';
import {z} from 'zod';
import {json} from '../../../../../../lib/api';
import {requireEditor,editorOrigin} from '../../../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../../../lib/editorial/web-store';
import {jobKey,jobFingerprint,canPublishWebJob,releaseKey} from '../../../../../../lib/editorial/web-jobs';
import type {WebJob,WebRelease} from '../../../../../../lib/editorial/web-types';
import {webError,requestBody} from '../../../../../../lib/editorial/web-api';
import {learningFingerprint} from '../../../../../../lib/editorial/learning-quizzes';
export const runtime='nodejs';
export const maxDuration=240;
export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){try{
 editorOrigin(req);await requireEditor();const input=z.object({fingerprint:z.string().regex(/^[a-f0-9]{64}$/),learningFingerprint:z.string().regex(/^[a-f0-9]{64}$/).optional(),reviewed:z.literal(true)}).strict().parse(await requestBody(req));
 const store=documentStore(),id=(await params).id,job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(!canPublishWebJob(job)||jobFingerprint(job)!==input.fingerprint)throw Error('PUBLICATION_CHECKS_FAILED');
 if(learningFingerprint(job)!==input.learningFingerprint)throw Error('QUIZ_REVIEW_CHANGED');
 const previous=await store.get<WebRelease>(releaseKey(job.issueDate));if(previous?.jobId===id)return json({released:true,date:previous.issueDate});
 const task=await startManualPublication(store,id,input.fingerprint,input.learningFingerprint);return json({accepted:true,status:task.status,date:job.issueDate},202);
}catch(e){return webError(e);}}
