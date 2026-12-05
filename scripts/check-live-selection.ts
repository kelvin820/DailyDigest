// Explicit, scoped deployment-build verification. Ordinary builds never run it.
// No credentials are exported and no public diagnostic endpoint is created.
import {createHash} from 'node:crypto';
import {databaseConfiguration,documentStore,WEB_PREFIX} from '../lib/editorial/web-store';
import {newsRoundKey,newsPlanKey,type NewsRound} from '../lib/editorial/news-config';
import {refreshNewsRound} from '../lib/editorial/news';

const mode=process.env.DD_SELECTION_CHECK;
if(mode!=='inspect'&&mode!=='resume-preview'&&mode!=='fresh-preview')throw Error('EXPLICIT_SELECTION_CHECK_REQUIRED');
const date=process.env.DD_SELECTION_CHECK_DATE;
if(date!=='2026-12-05')throw Error('SELECTION_CHECK_DATE_MISMATCH');
if(process.env.VERCEL_ENV!=='production')throw Error('PRODUCTION_CONFIGURATION_REQUIRED');
const config=databaseConfiguration();
if(config.source!=='marketplace'||new URL(config.url||'').hostname!=='oaeihtxvtljnpzuxqtvc.supabase.co')throw Error('SELECTION_CHECK_PROJECT_MISMATCH');
const store=documentStore(),failedId='6eed2c9d-d934-4368-a33d-840bb80a40f8';
const failed=await store.get<NewsRound>(newsRoundKey(failedId));
if(!failed||failed.issueDate!==date||failed.status!=='failed')throw Error('SELECTION_CHECK_ROUND_MISMATCH');
const output=failed.selectionCheckpoint?.output as {stories?:unknown[]}|undefined;
console.log('SELECTION_PRIOR '+JSON.stringify({id:failed.id,status:failed.status,error:failed.error,expected:failed.preselectedIds?.length,received:output?.stories?.length,usage:failed.usage,model:failed.invalidReplies?.[0]?.model}));
if(mode==='inspect'){
 const broken=await store.get<NewsRound>(newsRoundKey('6eed2c9d-d934-4368-a33d-840bb80a40f8'));
 console.log('SELECTION_INVALID '+JSON.stringify({usage:broken?.usage,readCount:broken?.readCandidates?.length,validation:broken?.invalidReplies?.map(r=>r.validation)}));
 for(const reply of broken?.invalidReplies??[])for(let i=0;i<reply.content.length;i+=1000)console.log('SELECTION_RAW '+JSON.stringify({offset:i,text:reply.content.slice(i,i+1000)}));
}else{
 const fingerprint=async()=>createHash('sha256').update(JSON.stringify(await Promise.all([
  store.get(newsPlanKey(date)),store.get(WEB_PREFIX+'release:'+date),store.get(WEB_PREFIX+'job:677184b6-5cd8-4836-9539-43ddca7155f8')
 ]))).digest('hex');
 const before=await fingerprint();
 // Stable ID prevents a deploy retry from repeating paid requests.
 const id=mode==='fresh-preview'?'4a55c4b1-f972-4437-b21c-01d4b271cc3d':'83cbbe35-7b71-4578-bebf-576f0e6f1b53';
 let result:NewsRound|null=null;
 try{result=await refreshNewsRound(store,date,id,{preview:true,...(mode==='resume-preview'?{resumeRoundId:failedId}:{}),maxModelRequests:mode==='fresh-preview'?2:1});}
 catch(e){
  result=await store.get<NewsRound>(newsRoundKey(id));
  console.log('SELECTION_FAILURE '+JSON.stringify({error:e instanceof Error?e.message:'UNKNOWN',round:result?.id,stage:result?.stage,usage:result?.usage,validation:result?.invalidReplies?.map(r=>r.validation)}));
 }finally{
  const after=await fingerprint();
  console.log('SELECTION_ISOLATION '+JSON.stringify({unchanged:before===after,before,after}));
  if(before!==after)throw Error('SELECTION_CHECK_LIVE_DOCUMENT_CHANGED');
 }
 console.log('SELECTION_RESULT '+JSON.stringify({id:result?.id,status:result?.status,error:result?.error,usage:result?.usage,count:result?.candidates.length,warnings:result?.warnings,resumedFrom:result?.resumedFrom}));
 for(const c of result?.candidates??[]){const role=result?.recommendations?.find(r=>r.id===c.id);console.log('SELECTION_STORY '+JSON.stringify({id:c.id,role:role?.role,fallback:role?.fallback,title:c.titleZh,originalTitle:c.title,url:c.url,publisher:c.publisher,summary:c.summaryZh,hook:c.angle?.hookZh,takeaway:c.angle?.takeawayZh,quote:c.angle?.evidenceQuote,ratings:c.angle?.ratings}));}
 if(result?.status!=='ready')throw Error('SELECTION_CHECK_NOT_READY');
}
