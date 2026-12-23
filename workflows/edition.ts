import {sleep} from 'workflow';
import {advanceEditionStep,collectStoriesStep,loadDailyStep,prepareDailyStep,recordDailyFailureStep,publicationStep,publishDailyStep,loadBackfillStep,prepareBackfillStep,reportBackfillStep,finishBackfillStep,verifyManualPublicationStep,finishManualPublicationStep,failManualPublicationStep,releasedPdfStep,finishReleasedPdfsStep,prepareStockStep,finishStockStep,probeTextProviderStep,recoverScheduledPublicationStep,warmPublishedAudioStep,warmPublishedGlossaryStep} from './steps';

export async function publishedMediaWorkflow(date:string){
 'use workflow';
 const editions=['elementary','junior','senior'] as const;
 const summary:Record<string,{audioReady:number;glossaryWarmed:number}>={};
 for(const edition of editions){
  const [audio,glossary]=await Promise.all([
   warmPublishedAudioStep(date,edition),
   warmPublishedGlossaryStep(date,edition),
  ]);
  summary[edition]={audioReady:audio.ready,glossaryWarmed:glossary.warmed};
 }
 return {status:'done',date,summary};
}

export async function publishedPdfWorkflow(id:string,fingerprint:string){
 'use workflow';let error:string|undefined;
 for(const edition of ['elementary','junior','senior'] as const){const failure=await releasedPdfStep(id,fingerprint,edition);if(failure)error=failure;}
 await finishReleasedPdfsStep(id,fingerprint,error);return {status:error?'partial':'ready'};
}

export async function stockStoryWorkflow(date:string){
 'use workflow';const selected=await prepareStockStep(date);if(!('id' in selected)||!selected.id)return selected;
 try{const state=await generateEditionWorkflow(selected.id);await finishStockStep(selected.id,state.status==='needs_review'?undefined:state.error??'STOCK_GENERATION_FAILED');return state;}
 catch(e){await finishStockStep(selected.id,e instanceof Error?e.message:'STOCK_GENERATION_FAILED');return {status:'failed'};}
}

export async function textProviderProbeWorkflow(id:string){
 'use workflow';return probeTextProviderStep(id);
}
export async function recoverScheduledPublicationWorkflow(date:string){
 'use workflow';return recoverScheduledPublicationStep(date);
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
  await sleep(new Date(plan.prepareAt));
  let selected:Awaited<ReturnType<typeof prepareDailyStep>>|undefined;
  for(let retry=0;retry<3;retry++){try{selected=await prepareDailyStep(date);break;}catch(error){if(String(error).includes('MODEL_RATE_LIMITED')&&retry<2)await sleep('1m');else if(String(error).includes('MODEL_SCHEMA_INVALID')&&retry===0)await sleep('10s');else throw error;}}
  if(!selected)throw Error('DAILY_PREPARATION_INCOMPLETE');if(selected.skip)return {status:'already_released_or_disabled'};
  const state=await generateEditionWorkflow(selected.id);
  if(state.status!=='needs_review'){await recordDailyFailureStep(date,state.error||'GENERATION_INCOMPLETE');return state;}
  // Publish the verified paper immediately; unfinished exercises stay private.
  // Render the final, non-preview PDFs before the publication deadline.
  const publication=await publicationStep(selected.id);
  // The configured time is the deadline. Leave one minute for workflow and DB
  // dispatch so a ready issue is visible by the scheduled publish time.
  await sleep(new Date(Date.parse(plan.publishAt)-60000));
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
   const publication=await publicationStep(id);await publishDailyStep(id,publication);await reportBackfillStep(campaignId,date);
  }catch(e){await reportBackfillStep(campaignId,date,e instanceof Error?e.message:'BACKFILL_FAILED');}
 }
 return (await finishBackfillStep(campaignId)).status;
}

export async function manualPublicationWorkflow(id:string,fingerprint:string){
 'use workflow';
 try{
  await verifyManualPublicationStep(id,fingerprint);
  return {status:'published',date:await finishManualPublicationStep(id,fingerprint)};
 }catch(error){await failManualPublicationStep(id,fingerprint,error instanceof Error?error.message:'PUBLICATION_FAILED');throw error;}
}
