import {FatalError} from 'workflow';
import {invalidateWebReleases} from '../lib/editorial/web-public';
import {revalidatePath} from 'next/cache';
import {documentStore} from '../lib/editorial/web-store';
import {advanceWebJob,retryWebPdfs,retryWebGeneration,retryPromptSnapshot,retryAutomaticNewsStory,jobKey,canPublishWebJob,jobFingerprint} from '../lib/editorial/web-jobs';
import {scheduledPlan,researchScheduledNews,prepareScheduledJob,recordNewsFailure,publishScheduledJob} from '../lib/editorial/news-schedule';
import type {WebJob,WebPdf} from '../lib/editorial/web-types';
import {editionKeys} from '../config/editions';
import {dispatchWebPdfs} from '../lib/pdf/dispatch';
import {verifyWebPdfs} from '../lib/editorial/web-files';
import {campaignKey,prepareBackfillDay,reportBackfillDay,type BackfillCampaign} from '../lib/editorial/backfill';
import {changeDocument} from '../lib/editorial/web-store';
import {publicationEditions} from '../lib/editorial/event-date';
import {publicationPlan} from '../lib/editorial/publication-plan';
import {lockLearning,learningFingerprint} from '../lib/editorial/learning-quizzes';
import {quizzesReady} from '../lib/editorial/learning-quizzes';
import {nextQuizRepair} from '../lib/editorial/quiz-repair';
import {retryTransientWebJob,transientModelError} from '../lib/editorial/usage-recovery';
import {prepareStoryTasks,collectStoryTasks} from '../lib/editorial/story-tasks';
import {hash} from '../lib/pipeline/state.mjs';
export async function collectStoriesStep(id:string){'use step';return collectStoryTasks(documentStore(),id);}
collectStoriesStep.maxRetries=0;
export async function repairDailyQuizzesStep(id:string){
 'use step';
 const store=documentStore();let job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(job.status==='needs_attention'&&transientModelError(job.error))job=await retryTransientWebJob(store,id);
 if(!quizzesReady(job)&&nextQuizRepair(job))job=await advanceWebJob(store,id,{repairQuizzes:true,maxModelSteps:3});
 if(job.status==='needs_attention'&&transientModelError(job.error))job=await retryTransientWebJob(store,id);
 return {ready:quizzesReady(job),repairable:!!nextQuizRepair(job)&&job.status!=='needs_attention',error:job.error,waitUntil:job.waitUntil};
}
repairDailyQuizzesStep.maxRetries=0;
export async function loadDailyStep(date:string){'use step';return scheduledPlan(documentStore(),date);}
export async function researchDailyStep(date:string){'use step';try{await researchScheduledNews(documentStore(),date);}catch{await recordNewsFailure(documentStore(),date,'EARLY_RESEARCH_FAILED_RETRY_AT_SELECTION');}}
researchDailyStep.maxRetries=0;
export async function prepareDailyStep(date:string){'use step';return prepareScheduledJob(documentStore(),date);}
prepareDailyStep.maxRetries=0;
export async function recordDailyFailureStep(date:string,code:string){'use step';await recordNewsFailure(documentStore(),date,code.replace(/https?:\/\/\S+/g,'[url]').slice(0,180));}
export async function advanceEditionStep(id:string){
 'use step';
 const store=documentStore();let job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(job.status==='needs_attention'&&transientModelError(job.error))job=await retryTransientWebJob(store,id);
 if(job.status==='needs_attention'&&job.error==='GENERATION_PROMPTS_CHANGED')job=await retryPromptSnapshot(store,id);
 if(job.status==='needs_attention'&&job.error?.startsWith('NEEDS_REVIEW:'))job=await retryAutomaticNewsStory(store,id);
 if(job.status==='needs_attention'&&!job.editions.length&&job.error==='MODEL_SCHEMA_INVALID'&&!job.activeStep)job=await retryWebGeneration(store,id);
 // PDF errors are safe to retry; an in-flight model request is never repeated.
 if(job.status==='needs_attention'&&job.editions.length===3&&!job.activeStep&&job.error?.startsWith('PDF_'))job=await retryWebPdfs(store,id);
 if(job.status!=='needs_attention'){
  if(!job.storyTask&&!job.editions.length&&job.facts.length===4&&job.input.kind==='news'&&job.input.autoSelect&&job.storyTaskCollection!==hash(job.facts.map(f=>f.story_id))){
   const tasks=await prepareStoryTasks(store,id);if(tasks)return {status:'pending' as const,error:null,waitUntil:undefined,storyTasks:tasks};
  }
  job=await advanceWebJob(store,id,{maxModelSteps:3,render:(j,e)=>dispatchWebPdfs(j,e)});
 }
 if(job.status==='needs_attention'&&transientModelError(job.error))job=await retryTransientWebJob(store,id);
 if(job.status==='needs_attention'&&job.error?.startsWith('NEEDS_REVIEW:'))job=await retryAutomaticNewsStory(store,id);
 return {status:job.status,error:job.error,waitUntil:job.waitUntil,storyTasks:undefined as string[]|undefined};
}
advanceEditionStep.maxRetries=0;
export async function publicationStep(id:string){
 'use step';
 const job=await documentStore().get<WebJob>(jobKey(id));if(!job||!canPublishWebJob(job))throw Error('PUBLICATION_CHECKS_FAILED');
 await verifyWebPdfs(job);const {releasedAt,folder}=await publicationPlan(documentStore(),id,jobFingerprint(job)),final=structuredClone(job);final.editions=publicationEditions(job,releasedAt);final.pdfs=[];
 for(const edition of editionKeys)final.pdfs.push(...await dispatchWebPdfs(final,edition,folder,jobFingerprint(job)));
 return {pdfs:final.pdfs,releasedAt,fingerprint:jobFingerprint(job)};
}
export async function publishDailyStep(id:string,publication:{pdfs:WebPdf[];releasedAt:string;fingerprint:string}){
 'use step';
 const current=await documentStore().get<WebJob>(jobKey(id));if(!current||!canPublishWebJob(current))throw Error('PUBLICATION_CHECKS_FAILED');
 await lockLearning(documentStore(),id,learningFingerprint(current));
 const release=await publishScheduledJob(documentStore(),id,{...publication,releasedAt:new Date().toISOString()});invalidateWebReleases();revalidatePath('/');revalidatePath('/issues');revalidatePath('/issues/'+release.issueDate);return release.issueDate;
}
export async function loadBackfillStep(id:string){
 'use step';const store=documentStore(),c=await store.get<BackfillCampaign>(campaignKey(id));if(!c||c.status!=='running')throw Error('BACKFILL_NOT_AUTHORIZED');
 const dates=c.dates.filter(date=>!c.reports.some(r=>r.date===date&&r.status==='published'&&r.imagesDone===12));
 const pending=await Promise.all(dates.map(async date=>({date,ready:c.jobs[date]?(await store.get<WebJob>(jobKey(c.jobs[date])))?.editions.length===3:false})));
 // Finish completed editorial work first when recovering a campaign.
 return pending.sort((a,b)=>Number(b.ready)-Number(a.ready)).map(p=>p.date);
}
export async function prepareBackfillStep(id:string,date:string){'use step';return prepareBackfillDay(documentStore(),id,date);}
prepareBackfillStep.maxRetries=0;
export async function reportBackfillStep(id:string,date:string,error?:string){'use step';await reportBackfillDay(documentStore(),id,date,error);}
export async function finishBackfillStep(id:string){'use step';return changeDocument<BackfillCampaign>(documentStore(),campaignKey(id),()=>{throw Error('NOT_FOUND');},c=>{c.status=c.reports.every(r=>r.status==='published'&&r.imagesDone===12)?'complete':'needs_attention';});}

export async function verifyManualPublicationStep(id:string,fingerprint:string){
 'use step';const {checkedPublicationJob}=await import('../lib/editorial/manual-publication');await verifyWebPdfs(await checkedPublicationJob(documentStore(),id,fingerprint));
}
export async function manualPublicationPdfStep(id:string,fingerprint:string,edition:typeof editionKeys[number]){
 'use step';const {preparePublicationEdition}=await import('../lib/editorial/manual-publication');try{await preparePublicationEdition(documentStore(),id,fingerprint,edition,dispatchWebPdfs);}catch(error){if(error instanceof Error&&/^PDF_(?:PAGE_COUNT|TOO_LARGE|SIZE_OR_PAGES|OVERFLOW|ARTICLE_FLOW|STORY_COUNT|MISSING_IMAGE|BODY_TOO_SMALL)$/.test(error.message))throw new FatalError(error.message);throw error;}
}
export async function finishManualPublicationStep(id:string,fingerprint:string){
 'use step';const {finishPublication}=await import('../lib/editorial/manual-publication');const release=await finishPublication(documentStore(),id,fingerprint);invalidateWebReleases();revalidatePath('/');revalidatePath('/issues');revalidatePath('/issues/'+release.issueDate);return release.issueDate;
}
export async function failManualPublicationStep(id:string,fingerprint:string,error:string){
 'use step';const {failPublication}=await import('../lib/editorial/manual-publication');await failPublication(documentStore(),id,fingerprint,error);
}
