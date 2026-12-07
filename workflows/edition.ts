import {sleep} from 'workflow';
import {advanceEditionStep,collectStoriesStep,loadDailyStep,researchDailyStep,prepareDailyStep,recordDailyFailureStep,publicationStep,publishDailyStep,loadBackfillStep,prepareBackfillStep,reportBackfillStep,finishBackfillStep,verifyManualPublicationStep,manualPublicationPdfStep,finishManualPublicationStep,failManualPublicationStep,repairDailyQuizzesStep} from './steps';

async function prepareDailyQuizzes(id:string){
 for(let i=0;i<48;i++){
  const state=await repairDailyQuizzesStep(id);if(state.ready)return;
  if(!state.repairable)throw Error(state.error||'QUIZ_REVIEW_REQUIRED');
  if(state.waitUntil)await sleep(new Date(state.waitUntil));else await sleep('1s');
 }
 throw Error('QUIZ_REPAIR_STEP_LIMIT');
}

export async function generateEditionWorkflow(id:string){
 'use workflow';
 let pdfRetries=0,formatRetries=0;
 for(let i=0;i<100;i++){
  const state=await advanceEditionStep(id);
  if(state.storyTasks){
   // Separate persisted jobs isolate checkpoints and unknown usage. Two at a
   // time bounds the shared model/image provider pressure.
   for(let offset=0;offset<state.storyTasks.length;offset+=2)await Promise.all(state.storyTasks.slice(offset,offset+2).map(child=>generateEditionWorkflow(child)));
   await collectStoriesStep(id);continue;
  }
  if(state.status==='needs_review')return state;
  if(state.status==='needs_attention'){
   if(state.error?.startsWith('PDF_')&&pdfRetries++<2){await sleep('10s');continue;}
   if(state.error==='MODEL_SCHEMA_INVALID'&&formatRetries++<1){await sleep('10s');continue;}
   return state;
  }
  if(state.waitUntil)await sleep(new Date(state.waitUntil));else await sleep('1s');
 }
 return {status:'needs_attention',error:'WORKFLOW_STEP_LIMIT'};
}
export async function dailyEditionWorkflow(date:string){
 'use workflow';
 try{
  const plan=await loadDailyStep(date);if(!plan.enabled)return {status:'disabled'};
  await sleep(new Date(plan.researchAt));await researchDailyStep(date);
  await sleep(new Date(plan.prepareAt));
  let selected:Awaited<ReturnType<typeof prepareDailyStep>>|undefined;
  for(let retry=0;retry<3;retry++){try{selected=await prepareDailyStep(date);break;}catch(error){if(String(error).includes('MODEL_RATE_LIMITED')&&retry<2)await sleep('1m');else if(String(error).includes('MODEL_SCHEMA_INVALID')&&retry===0)await sleep('10s');else throw error;}}
  if(!selected)throw Error('DAILY_PREPARATION_INCOMPLETE');if(selected.skip)return {status:'already_released_or_disabled'};
  const state=await generateEditionWorkflow(selected.id);
  if(state.status!=='needs_review'){await recordDailyFailureStep(date,state.error||'GENERATION_INCOMPLETE');return state;}
  await prepareDailyQuizzes(selected.id);
  // Render the final, non-preview PDFs before the publication deadline.
  const publication=await publicationStep(selected.id);
  await sleep(new Date(plan.publishAt));
  await publishDailyStep(selected.id,publication);return {status:'published',id:selected.id};
 }catch(error){await recordDailyFailureStep(date,error instanceof Error?error.message:'DAILY_PUBLICATION_FAILED');throw error;}
}
export async function backfillWeekWorkflow(campaignId:string){
 'use workflow';
 const dates=await loadBackfillStep(campaignId);
 // One issue at a time keeps shared provider rate limits and spending bounded.
 for(const date of dates){
  try{
   let id:string|undefined;for(let retry=0;retry<3;retry++){try{id=await prepareBackfillStep(campaignId,date);break;}catch(error){if(retry===2||!String(error).includes('MODEL_RATE_LIMITED'))throw error;await sleep('1m');}}
   if(!id)throw Error('BACKFILL_PREPARATION_INCOMPLETE');const state=await generateEditionWorkflow(id);
   if(state.status!=='needs_review'){await reportBackfillStep(campaignId,date,state.error||'GENERATION_INCOMPLETE');continue;}
   await prepareDailyQuizzes(id);const publication=await publicationStep(id);await publishDailyStep(id,publication);await reportBackfillStep(campaignId,date);
  }catch(e){await reportBackfillStep(campaignId,date,e instanceof Error?e.message:'BACKFILL_FAILED');}
 }
 return (await finishBackfillStep(campaignId)).status;
}

export async function manualPublicationWorkflow(id:string,fingerprint:string){
 'use workflow';
 try{
  await verifyManualPublicationStep(id,fingerprint);
  for(const edition of ['elementary','junior','senior'] as const)await manualPublicationPdfStep(id,fingerprint,edition);
  return {status:'published',date:await finishManualPublicationStep(id,fingerprint)};
 }catch(error){await failManualPublicationStep(id,fingerprint,error instanceof Error?error.message:'PUBLICATION_FAILED');throw error;}
}
