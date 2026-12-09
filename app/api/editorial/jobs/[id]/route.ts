import {learningFingerprint} from '../../../../../lib/editorial/learning-quizzes';
import {publicationTaskKey,type PublicationTask} from '../../../../../lib/editorial/manual-publication';
import {newsPlanKey,type NewsPlan} from '../../../../../lib/editorial/news-config';
import type {WebRelease} from '../../../../../lib/editorial/web-types';
import {json} from '../../../../../lib/api';
import {requireEditor,editorOrigin,validSetupAuthorization} from '../../../../../lib/editorial/web-auth';
import {documentStore,WEB_PREFIX} from '../../../../../lib/editorial/web-store';
import {startEdition} from '../../../../../lib/editorial/background';
import {advanceWebJob,retryWebPdfs,retryWebGeneration,jobKey,jobFingerprint,canPublishWebJob,releaseKey} from '../../../../../lib/editorial/web-jobs';
import type {WebJob} from '../../../../../lib/editorial/web-types';
import {webError} from '../../../../../lib/editorial/web-api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=240;
const reviewFields=['input','id','issueDate','status','usage','pdfs','error','events','editions','reviews','activeStep','lease','execution','imageStates','imageErrors','drafts','facts','learningVersion','quizzes','quizRequest','quizLockedAt'] as const;
export async function GET(_req:Request,{params}:{params:Promise<{id:string}>}){try{
 await requireEditor();const store=documentStore(),job=await store.get<WebJob>(jobKey((await params).id),reviewFields);if(!job)throw Error('NOT_FOUND');
 const fingerprint=jobFingerprint(job),quizFingerprint=learningFingerprint(job),[release,task,plan]=await Promise.all([store.get<WebRelease>(releaseKey(job.issueDate),['jobId','releasedAt','pdfs','pdfStatus','pdfError']),store.get<PublicationTask>(publicationTaskKey(job.id,fingerprint)),store.get<NewsPlan>(newsPlanKey(job.issueDate),['error','updatedAt'])]);
 const {facts:_facts,drafts:_drafts,...view}=job;
 return json({job:{...view,...(release?.jobId===job.id?{pdfs:release.pdfs}:{})},fingerprint,learningFingerprint:quizFingerprint,canPublish:canPublishWebJob(job),published:release?.jobId===job.id,publication:release?.jobId===job.id?{status:'published',pdfs:release.pdfs.length,pdfStatus:release.pdfStatus,pdfError:release.pdfError,failures:task?.failures,approvedAt:task?.learningFingerprint===quizFingerprint?task?.approvedAt:undefined}:task?{status:task.status,pdfs:task.pdfs.length,error:task.error,updatedAt:task.updatedAt,failures:task.failures,approvedAt:task.learningFingerprint===quizFingerprint?task.approvedAt:undefined}:plan?.error?{status:'failed',pdfs:0,error:plan.error,failures:[{at:plan.updatedAt,detail:plan.error}]}:null});
}catch(e){return webError(e);}}

export async function POST(req:Request,{params}:{params:Promise<{id:string}>}){try{
 editorOrigin(req);const automation=validSetupAuthorization(req.headers.get('authorization'));if(!automation)await requireEditor();
 const store=documentStore(),id=(await params).id;
 if(!automation&&req.headers.get('x-dayday-advance')!=='confirmed'){const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');return json({job,fingerprint:jobFingerprint(job),canPublish:canPublishWebJob(job),advanced:false});}
 if(automation){const old=await store.get<WebJob>(jobKey(id));if(!old||old.editions.length!==3||old.activeStep)throw Error('FORBIDDEN');if(old.status==='needs_attention')await retryWebPdfs(store,id);}
 const current=await store.get<WebJob>(jobKey(id));if(current?.execution==='workflow'){
  const run=await store.get<{runId:string}>(WEB_PREFIX+'workflow:job:'+id);if(!run)await startEdition(store,id);
  return json({job:current,fingerprint:jobFingerprint(current),canPublish:canPublishWebJob(current)});
 }
 const job=await advanceWebJob(store,id,{maxModelSteps:3});return json({job,fingerprint:jobFingerprint(job),canPublish:canPublishWebJob(job)});
}catch(e){return webError(e);}}
export async function PATCH(req:Request,{params}:{params:Promise<{id:string}>}){try{editorOrigin(req);await requireEditor();const store=documentStore(),id=(await params).id,current=await store.get<WebJob>(jobKey(id));if(!current)throw Error('NOT_FOUND');const job=current.editions.length?await retryWebPdfs(store,id):await retryWebGeneration(store,id);if(job.execution==='workflow')await startEdition(store,id,job.version);return json({job,fingerprint:jobFingerprint(job),canPublish:canPublishWebJob(job)});}catch(e){return webError(e);}}
