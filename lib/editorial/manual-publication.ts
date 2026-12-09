import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';
import {jobKey,jobFingerprint,canPublishWebJob,publishWebJob,releaseKey} from './web-jobs';
import {publicationPlan} from './publication-plan';
import {publicationEditions} from './event-date';
import {newsPlanKey,type NewsPlan} from './news-config';
import type {WebJob,WebPdf,WebRelease} from './web-types';
import type {Edition} from '../../config/editions';
import {learningFingerprint,lockLearning} from './learning-quizzes';
import {hash} from '../pipeline/state.mjs';

export type PublicationTask={version:number;jobId:string;fingerprint:string;learningFingerprint?:string;status:'preparing'|'failed'|'published';attempt:number;pdfs:WebPdf[];approvedAt:string;updatedAt:string;runId?:string;error?:string|null;failures?:{at:string;detail:string}[]};
export const publicationTaskKey=(id:string,fingerprint:string)=>WEB_PREFIX+'manual-publication:'+id+':'+fingerprint;
const now=()=>new Date().toISOString();
export async function checkedPublicationJob(store:DocumentStore,id:string,fingerprint:string){
 const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(jobFingerprint(job)!==fingerprint)throw Error('REVIEW_VERSION_CHANGED');
 const task=await store.get<PublicationTask>(publicationTaskKey(id,fingerprint));
 if(job.learningVersion&&task&&task.learningFingerprint!==learningFingerprint(job))throw Error('QUIZ_REVIEW_CHANGED');
 if(!canPublishWebJob(job))throw Error('PUBLICATION_CHECKS_FAILED');return job;
}
export async function queuePublication(store:DocumentStore,id:string,fingerprint:string,expectedLearning?:string){
 const current=await store.get<WebJob>(jobKey(id));if(!current||jobFingerprint(current)!==fingerprint||!canPublishWebJob(current))throw Error('PUBLICATION_CHECKS_FAILED');
 await lockLearning(store,id,expectedLearning);
 return changeDocument<PublicationTask>(store,publicationTaskKey(id,fingerprint),()=>({version:0,jobId:id,fingerprint,...(expectedLearning?{learningFingerprint:expectedLearning}:{}),status:'preparing',attempt:1,pdfs:[],approvedAt:now(),updatedAt:now()}),task=>{
  if(task.status==='failed'){task.status='preparing';task.attempt++;task.learningFingerprint=expectedLearning;task.approvedAt=now();task.error=null;delete task.runId;task.updatedAt=now();}
 });
}
export async function preparePublicationEdition(store:DocumentStore,id:string,fingerprint:string,edition:Edition,render:(job:WebJob,edition:Edition,folder:string,fingerprint:string)=>Promise<WebPdf[]>){
 const job=await checkedPublicationJob(store,id,fingerprint),key=publicationTaskKey(id,fingerprint),task=await store.get<PublicationTask>(key);
 if(!task||!['preparing','published'].includes(task.status))throw Error('PUBLICATION_NOT_QUEUED');
 const plan=await publicationPlan(store,id,fingerprint),path=`web-editorial/${id}/${plan.folder}/`;
 if(task.pdfs.filter(p=>p.edition===edition&&p.path.startsWith(path)).length===2)return;
 const released=await store.get<WebRelease>(releaseKey(job.issueDate));
 const final={...job,editions:publicationEditions(job,released?.jobId===id?released.releasedAt:plan.releasedAt),pdfs:task.pdfs};
 let pdfs:WebPdf[];
 try{pdfs=await render(final,edition,plan.folder,fingerprint);}catch(error){
  const saved=await store.get<{pdfs:WebPdf[]}>(WEB_PREFIX+'pdf:render:'+hash({id,edition,folder:plan.folder,fingerprint,releasedAt:final.editions[0].publishedAt}));
  const partial=(saved?.pdfs??[]).filter(p=>p.edition===edition&&p.pages===2&&['color','ink'].includes(p.mode)&&p.path===path+edition+'-'+p.mode+'.pdf'&&/^[a-f0-9]{64}$/.test(p.sha256));
  const detail=error instanceof Error&&'pdfDiagnostic' in error&&error.pdfDiagnostic?JSON.stringify(error.pdfDiagnostic):error instanceof Error?error.message:'PDF_FAILED';
  await changeDocument<PublicationTask>(store,key,()=>task,t=>{for(const file of partial)t.pdfs=t.pdfs.filter(p=>p.path!==file.path).concat(file);t.error=(edition+' · '+detail).replace(/https?:\/\/\S+/g,'[url]').slice(0,500);t.updatedAt=now();t.failures=[...(t.failures??[]),{at:now(),detail:t.error}].slice(-12);});throw error;
 }
 if(pdfs.length!==2||new Set(pdfs.map(p=>p.mode)).size!==2||pdfs.some(p=>p.edition!==edition||p.path!==path+edition+'-'+p.mode+'.pdf'))throw Error('PDF_CHECKS_FAILED');
 await changeDocument<PublicationTask>(store,key,()=>{throw Error('PUBLICATION_NOT_QUEUED');},t=>{if(!['preparing','published'].includes(t.status))throw Error('PUBLICATION_NOT_QUEUED');t.pdfs=t.pdfs.filter(p=>p.edition!==edition).concat(pdfs);t.error=null;t.updatedAt=now();});
}
export async function finishPublication(store:DocumentStore,id:string,fingerprint:string){
 const job=await checkedPublicationJob(store,id,fingerprint),key=publicationTaskKey(id,fingerprint),task=await store.get<PublicationTask>(key),prior=await store.get<WebRelease>(releaseKey(job.issueDate));
 if(!task||task.status!=='preparing'&&prior?.jobId!==id)throw Error('PUBLICATION_NOT_QUEUED');
 const release=prior?.jobId===id?prior:await publishWebJob(store,id,fingerprint,true,{pdfs:task.pdfs,releasedAt:now()});
 await changeDocument<PublicationTask>(store,key,()=>{throw Error('PUBLICATION_NOT_QUEUED');},t=>{t.status='published';t.error=null;t.updatedAt=now();});
 const plan=await store.get<NewsPlan>(newsPlanKey(job.issueDate));if(plan?.jobId===id)await changeDocument<NewsPlan>(store,newsPlanKey(job.issueDate),()=>plan,p=>{p.error=null;p.updatedAt=now();});
 return release;
}
export async function failPublication(store:DocumentStore,id:string,fingerprint:string,error:unknown){
 const message=error instanceof Error?error.message:String(error),code=message.replace(/https?:\/\/\S+/g,'[url]').slice(0,500);
 return changeDocument<PublicationTask>(store,publicationTaskKey(id,fingerprint),()=>{throw Error('PUBLICATION_NOT_QUEUED');},task=>{if(task.status==='published')return;task.status='failed';task.error=(code+(task.error?' · '+task.error:'')).slice(0,700);task.updatedAt=now();task.failures=[...(task.failures??[]),{at:now(),detail:task.error}].slice(-12);});
}

// PDF receipts are attached independently. The published article snapshot and
// its release time never change, even when only some files were produced.
export async function attachPublishedPdfs(store:DocumentStore,id:string,fingerprint:string,error?:string){
 const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 const task=await store.get<PublicationTask>(publicationTaskKey(id,fingerprint));
 return changeDocument<WebRelease>(store,releaseKey(job.issueDate),()=>{throw Error('NOT_PUBLISHED');},release=>{
  if(release.jobId!==id||release.fingerprint!==fingerprint)throw Error('REVIEW_VERSION_CHANGED');
  release.pdfs=task?.pdfs??release.pdfs;
  release.pdfStatus=release.pdfs.length===6?'ready':error?'failed':'pending';
  release.pdfError=error??null;
 });
}
