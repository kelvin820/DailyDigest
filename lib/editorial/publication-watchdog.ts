import {getNewsSettings,newsPlanKey,emptyNewsPlan,scheduleTimes,type NewsPlan} from './news-config';
import {jobKey,releaseKey,retryAutomaticNewsStory,canPublishWebJob} from './web-jobs';
import {retryTransientWebJob,transientModelError} from './usage-recovery';
import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';
import type {WebJob,WebRelease} from './web-types';
import {isPublicationDate,preparationLeadDays,nextPublicationDate,previousPublicationBefore,publicationCadence} from '../../config/publication-cadence.mjs';
export type PublicationHealth={version:number;date:string;checkedAt:string;status:'disabled'|'not_due'|'published'|'running'|'recovering'|'blocked'|'missed_deadline';reason?:string;attempts:number;optionalQuizRecovery?:boolean;articleFirstRecovery?:boolean};
export const publicationHealthKey=(date:string)=>WEB_PREFIX+'publication-health:'+date;
export async function inspectPublicationWindow(store:DocumentStore,today:string,services:Parameters<typeof inspectPublication>[2]){
 const upcoming=await inspectPublication(store,nextPublicationDate(today),services);
 const previousDate=previousPublicationBefore(today);
 const previous=previousDate>=nextPublicationDate(publicationCadence.effectiveFrom)?await inspectPublication(store,previousDate,services):null;
 return {upcoming,previous};
}
export async function inspectPublication(store:DocumentStore,date:string,services:{now?:number;runStatus:(id:string)=>Promise<string>;start:(date:string)=>Promise<string>;startPdfs?:(id:string,fingerprint:string)=>Promise<string>}){
 const now=services.now??Date.now(),settings=await getNewsSettings(store),[plan,release,prior]=await Promise.all([store.get<NewsPlan>(newsPlanKey(date)),store.get<WebRelease>(releaseKey(date)),store.get<PublicationHealth>(publicationHealthKey(date))]);
 const times=scheduleTimes(date,settings.publishTime,settings.selectionTime),prepare=Date.parse(times.prepareAt)-preparationLeadDays(date)*86400000,deadline=Date.parse(times.publishAt);
 const finish=async(status:PublicationHealth['status'],reason?:string,attempts=prior?.attempts??0)=>changeDocument<PublicationHealth>(store,publicationHealthKey(date),()=>({version:0,date,checkedAt:new Date(now).toISOString(),status,attempts}),p=>{p.checkedAt=new Date(now).toISOString();p.status=status;p.attempts=attempts;p.reason=reason;});
 if(!settings.autoEnabled)return finish('disabled');
 if(release){if(release.pdfStatus==='pending'&&services.startPdfs)try{await services.startPdfs(release.jobId,release.fingerprint);}catch{console.warn('published_pdf_start_deferred');}return finish('published');}
 if(!isPublicationDate(date))return finish('not_due','NOT_A_PUBLICATION_DAY');
 if(now<prepare)return finish('not_due');
 let job=plan?.jobId?await store.get<WebJob>(jobKey(plan.jobId)):null;
 let status='none';if(plan?.runId){try{status=await services.runStatus(plan.runId);}catch{return finish(now>=deadline?'missed_deadline':'blocked','WORKFLOW_STATUS_UNAVAILABLE');}}
 if(['running','pending'].includes(status)){
  const stalled=job&&['running','pending'].includes(job.status)&&Date.parse(job.updatedAt)<now-20*60000;
  return finish(now>=deadline?'missed_deadline':stalled?'blocked':'running',now>=deadline?'PUBLICATION_OVERDUE':stalled?'GENERATION_PROGRESS_STALE':undefined);
 }
 // No second execution can be started when state is unknown or a live lease exists.
 if(!['none','failed','cancelled','canceled','completed'].includes(status))return finish('blocked','WORKFLOW_STATUS_UNKNOWN');
 if(job?.lease&&job.lease.expiresAt>now)return finish('running');
 if(now>Date.parse(date+'T23:59:59.999+08:00'))return finish('missed_deadline','RECOVERY_WINDOW_EXPIRED');
 // One migration recovery for an already finished paper stranded by the former
 // mandatory-quiz gate. No generation or repair is needed, and it cannot loop.
 const articleFirstRecovery=!!job&&!!job.error?.startsWith('PDF_')&&canPublishWebJob(job)&&!prior?.articleFirstRecovery;
 const optionalQuizRecovery=plan?.error==='QUIZ_REVIEW_REQUIRED'&&!!job&&canPublishWebJob(job)&&!prior?.optionalQuizRecovery;
 if((prior?.attempts??0)>=2&&!optionalQuizRecovery&&!articleFirstRecovery)return finish(now>=deadline?'missed_deadline':'blocked','WATCHDOG_RETRY_LIMIT');
 if(job?.status==='needs_attention'){
  if(transientModelError(job.error)){
   const recovered=await retryTransientWebJob(store,job.id);if(recovered.status==='needs_attention')return finish('blocked',recovered.error??'REVIEW_REQUIRED');
  }else if(job.error?.startsWith('NEEDS_REVIEW:')){
   job=await retryAutomaticNewsStory(store,job.id);if(job.status==='needs_attention')return finish('blocked',job.error??'REVIEW_REQUIRED');
  }else if(!(job.error?.startsWith('PDF_')||job.error==='MODEL_SCHEMA_INVALID'&&!job.activeStep||job.error==='GENERATION_PROMPTS_CHANGED'))return finish('blocked',job.error??'REVIEW_REQUIRED');
 }
 if(job?.activeStep&&!transientModelError(job.error))return finish('blocked','USAGE_RECONCILIATION_REQUIRED');
 // Claim the bounded attempt before starting a durable hook; repeated cron calls
 // cannot fan out generation. The job's own checkpoints and leases still apply.
 const attempts=(prior?.attempts??0)+1,health=await changeDocument<PublicationHealth>(store,publicationHealthKey(date),()=>({version:0,date,checkedAt:new Date(0).toISOString(),status:'not_due',attempts:0}),p=>{
  if(p.status==='recovering'&&Date.parse(p.checkedAt)>now-600000)throw Error('WATCHDOG_ALREADY_RECOVERING');
  if(articleFirstRecovery){if(p.articleFirstRecovery)throw Error('WATCHDOG_RETRY_LIMIT');p.articleFirstRecovery=true;}
  else if(optionalQuizRecovery){if(p.optionalQuizRecovery)throw Error('WATCHDOG_RETRY_LIMIT');p.optionalQuizRecovery=true;}
  else if(p.attempts>=2)throw Error('WATCHDOG_RETRY_LIMIT');p.status='recovering';p.attempts++;p.checkedAt=new Date(now).toISOString();delete p.reason;
 });
 await changeDocument<NewsPlan>(store,newsPlanKey(date),()=>emptyNewsPlan(date),p=>{p.workflowAttempt=(p.workflowAttempt??0)+1;p.updatedAt=new Date(now).toISOString();});
 try{await services.start(date);}catch{return finish('blocked','WORKFLOW_RECOVERY_START_FAILED',health.attempts);}
 return {...health,attempts:Math.max(attempts,health.attempts)};
}
