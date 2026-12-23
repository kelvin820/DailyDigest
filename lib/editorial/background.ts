import {start,getRun} from 'workflow/api';
import {HookConflictError} from 'workflow/errors';
import {dailyEditionWorkflow,generateEditionWorkflow,backfillWeekWorkflow,manualPublicationWorkflow,publishedPdfWorkflow,publishedMediaWorkflow,stockStoryWorkflow} from '../../workflows/edition';
import {campaignKey,type BackfillCampaign} from './backfill';
import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';
import {newsPlanKey,emptyNewsPlan,type NewsPlan} from './news-config';
import {weeklyVocabularyWorkflow} from '../../workflows/weekly-vocabulary';
import {sundayOnDate} from '../reader/weekly-vocabulary';
import {isPublicationDate} from '../../config/publication-cadence.mjs';
export async function startWeeklyVocabulary(store:DocumentStore,date:string,attempt=0){
 if(!sundayOnDate(date))return null;
 let runId:string;try{runId=(await start(weeklyVocabularyWorkflow,[date],{experimental_hook:{token:'dayday:weekly-vocabulary:v1:'+date+(attempt?':retry:'+attempt:''),experimental_minRetention:'7 days'}})).runId;}
 catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;runId=e.conflictingRunId;}
 await changeDocument<{version:number;runId:string}>(store,WEB_PREFIX+'workflow:weekly-vocabulary:'+date,()=>({version:0,runId}),v=>{v.runId=runId;});return runId;
}
export async function startEdition(store:DocumentStore,id:string,attempt=0){
 let runId:string;try{runId=(await start(generateEditionWorkflow,[id],{experimental_hook:{token:'dayday:edition:'+id+(attempt?':resume:'+attempt:''),experimental_minRetention:'7 days'}})).runId;}
 catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;runId=e.conflictingRunId;}
 await changeDocument<{version:number;runId:string}>(store,WEB_PREFIX+'workflow:job:'+id,()=>({version:0,runId}),v=>{v.runId=runId;});return runId;
}
export async function startDaily(store:DocumentStore,date:string){
 if(!isPublicationDate(date))throw Error('PUBLICATION_NOT_SCHEDULED');
 const plan=await store.get<NewsPlan>(newsPlanKey(date)),attempt=plan?.workflowAttempt||0;
 let runId:string;try{runId=(await start(dailyEditionWorkflow,[date],{experimental_hook:{token:'dayday:daily:noon-ai-v6:'+date+(attempt?':recovery:'+attempt:''),experimental_minRetention:'7 days'}})).runId;}
 catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;runId=e.conflictingRunId;}
 await changeDocument<NewsPlan>(store,newsPlanKey(date),()=>emptyNewsPlan(date),p=>{p.runId=runId;p.updatedAt=new Date().toISOString();});return runId;
}
export async function startBackfill(store:DocumentStore,id:string){
 const campaign=await store.get<BackfillCampaign>(campaignKey(id));if(!campaign)throw Error('NOT_FOUND');
 let runId:string;try{runId=(await start(backfillWeekWorkflow,[id],{experimental_hook:{token:'dayday:backfill:'+id+':'+(campaign.attempt??1),experimental_minRetention:'7 days'}})).runId;}
 catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;runId=e.conflictingRunId;}
 await changeDocument<BackfillCampaign>(store,campaignKey(id),()=>{throw Error('NOT_FOUND');},c=>{c.runId=runId;});return runId;
}

export async function startManualPublication(store:DocumentStore,id:string,fingerprint:string,learningFingerprint?:string){
 const {queuePublication,publicationTaskKey,failPublication}=await import('./manual-publication');
 const task=await queuePublication(store,id,fingerprint,learningFingerprint);if(task.status==='published'||task.runId)return task;
 try{
  let runId:string;try{runId=(await start(manualPublicationWorkflow,[id,fingerprint],{experimental_hook:{token:'dayday:manual-publication:'+id+':'+fingerprint+':'+task.attempt,experimental_minRetention:'7 days'}})).runId;}
  catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;runId=e.conflictingRunId;}
  return changeDocument<import('./manual-publication').PublicationTask>(store,publicationTaskKey(id,fingerprint),()=>task,t=>{t.runId=runId;t.updatedAt=new Date().toISOString();});
 }catch(error){await failPublication(store,id,fingerprint,error);throw error;}
}

export async function startPublishedPdfs(store:DocumentStore,id:string,fingerprint:string,retry=false){
 const key=WEB_PREFIX+'workflow:published-pdfs:'+id+':'+fingerprint;
 const prior=await store.get<{version:number;runId:string;attempt?:number}>(key);if(prior&&!retry)return prior.runId;
 if(prior){const status=await getRun(prior.runId).status;if(['running','pending'].includes(status))return prior.runId;}
 const attempt=(prior?.attempt??(prior?1:0))+1;if(attempt>3)throw Error('PDF_RETRY_LIMIT');
 const token='dayday:published-pdfs:v1:'+id+':'+fingerprint+(attempt>1?':retry:'+attempt:'');
 let runId:string;try{runId=(await start(publishedPdfWorkflow,[id,fingerprint],{experimental_hook:{token,experimental_minRetention:'7 days'}})).runId;}
 catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;runId=e.conflictingRunId;}
 await changeDocument<{version:number;runId:string;attempt?:number}>(store,key,()=>({version:0,runId}),v=>{v.runId=runId;v.attempt=attempt;});return runId;
}

export async function startStockPreparation(date:string,slot:number){
 const token='dayday:story-stock:v1:'+date+':'+slot;
 try{return (await start(stockStoryWorkflow,[date],{experimental_hook:{token,experimental_minRetention:'7 days'}})).runId;}
 catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;return e.conflictingRunId;}
}

export async function startPublishedMedia(store:DocumentStore,date:string,attempt=0){
 const key=WEB_PREFIX+'workflow:published-media:'+date;
 const token='dayday:published-media:v1:'+date+(attempt?':retry:'+attempt:'');
 let runId:string;
 try{runId=(await start(publishedMediaWorkflow,[date],{experimental_hook:{token,experimental_minRetention:'7 days'}})).runId;}
 catch(e){if(!HookConflictError.is(e)||!e.conflictingRunId)throw e;runId=e.conflictingRunId;}
 await changeDocument<{version:number;runId:string}>(store,key,()=>({version:0,runId}),v=>{v.runId=runId;});
 return runId;
}
