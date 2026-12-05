import {sleep} from 'workflow';
export async function prepareWeeklyVocabularyStep(sunday:string){
 'use step';
 const {documentStore}=await import('../lib/editorial/web-store');const {prepareWeeklyVocabulary}=await import('../lib/editorial/weekly-vocabulary');
 return (await prepareWeeklyVocabulary(documentStore(),sunday)).status;
}
export async function renderWeeklyVocabularyStep(sunday:string,edition:'elementary'|'junior'|'senior'){
 'use step';
 const {documentStore,serviceDatabase}=await import('../lib/editorial/web-store'),{renderWeeklyVocabularyEdition}=await import('../lib/editorial/weekly-vocabulary'),{renderWeeklyVocabulary}=await import('../lib/pdf/weekly-vocabulary');
 return (await renderWeeklyVocabularyEdition(documentStore(),sunday,edition,{render:renderWeeklyVocabulary,upload:async(path,bytes)=>{const {error}=await serviceDatabase().storage.from('issue-files').upload(path,bytes,{contentType:'application/pdf',upsert:true});if(error)throw Error('WEEKLY_PDF_STORAGE_FAILED');}})).status;
}
export async function finishWeeklyVocabularyStep(){
 'use step';
 const {revalidateTag,revalidatePath}=await import('next/cache');revalidateTag('dayday-weekly-vocabulary',{expire:0});revalidatePath('/issues');
}
export async function weeklyVocabularyWorkflow(sunday:string){
 'use workflow';
 // The existing daily cron starts this on Sunday midnight in Taipei.
 // Collect after the noon issue; this workflow is independent of daily production.
 await sleep(new Date(sunday+'T13:00:00+08:00'));
 if(await prepareWeeklyVocabularyStep(sunday)==='empty')return {status:'empty'};
 for(const edition of ['elementary','junior','senior'] as const)await renderWeeklyVocabularyStep(sunday,edition);
 await finishWeeklyVocabularyStep();return {status:'ready'};
}
