// Explicit CI-only HTTP verification of the built app against the linked backend.
// No credentials are exported; no issue/job/release or PDF generation endpoint is called.
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash,randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import {PDFDocument} from 'pdf-lib';
import {z} from 'zod';
import {databaseConfiguration,documentStore,WEB_PREFIX} from '../lib/editorial/web-store';
import {newsPlanKey,newsRoundKey,getNewsSettings,type NewsRound,type NewsPlan} from '../lib/editorial/news-config';
import type {WebRelease,WebJob} from '../lib/editorial/web-types';
import {editionSchema} from '../lib/schemas/edition';
import {quizErrors,quizSlot} from '../lib/learning/quiz';
import {validQuiz,sourceHash} from '../lib/learning/quiz-server';
import {isLengthReminder} from '../lib/editorial/readability';
import {learningTermKey} from '../lib/content/vocabulary.mjs';
import {canPublishWebJob} from '../lib/editorial/web-jobs';

if(process.env.DD_SELECTION_API_TEST!=='1'||process.env.VERCEL_ENV!=='production')throw Error('EXPLICIT_SERVER_API_TEST_REQUIRED');
const config=databaseConfiguration();if(config.source!=='marketplace'||new URL(config.url||'').hostname!=='oaeihtxvtljnpzuxqtvc.supabase.co')throw Error('API_CHECK_PROJECT_MISMATCH');
const date=z.enum(['2026-12-05','2026-12-06']).parse(process.env.DD_SELECTION_CHECK_DATE),publishedDate='2026-12-05';
const roundId=z.uuid().parse(process.env.DD_SELECTION_API_ROUND),store=documentStore();
const [round,release]=await Promise.all([store.get<NewsRound>(newsRoundKey(roundId)),store.get<WebRelease>(WEB_PREFIX+'release:'+publishedDate)]);
if(!round||round.status!=='ready'||round.issueDate!==date||!release)throw Error('API_CHECK_READY_DATA_REQUIRED');
const [baseline,dayUsage]=await Promise.all([store.get<WebJob>(WEB_PREFIX+'job:'+release.jobId,['usage','learningVersion']),store.get<{calls:number;tokens:number;spent:number}>(WEB_PREFIX+'usage:'+date)]);
const configured=(name:string,fallback:number)=>Number(process.env[name])>0?Number(process.env[name]):fallback;
const projectedTokens=(baseline?.usage.inputTokens??0)+(baseline?.usage.outputTokens??0)+round.usage.inputTokens+round.usage.outputTokens;
console.log('SELECTION_PUBLISH_BUDGET_CHECK '+JSON.stringify({date,publishedDate,baselineUsage:baseline?.usage,baselineLearningVersion:baseline?.learningVersion??null,selectionSettledUsage:round.usage,selectorMatchesApproved:process.env.SELECTOR_MODEL?.trim()==='nvidia/nemotron-3-ultra-550b-a55b',configured:{calls:configured('MAX_MODEL_CALLS',100),tokens:configured('MAX_MODEL_TOKENS',200000),usd:configured('DAILY_BUDGET_USD',2)},currentDay:dayUsage?{calls:dayUsage.calls,tokens:dayUsage.tokens,spent:dayUsage.spent}:null,historicalBaselinePlusSelectionTokens:projectedTokens,remainingAtHistoricalBaseline:configured('MAX_MODEL_TOKENS',200000)-projectedTokens,projectionIsNotFutureUsageGuarantee:true}));
const [todayPlan,todayRelease,settings]=await Promise.all([store.get<NewsPlan>(newsPlanKey(date)),store.get<WebRelease>(WEB_PREFIX+'release:'+date),getNewsSettings(store)]);
const todayJob=todayPlan?.jobId?await store.get<WebJob>(WEB_PREFIX+'job:'+todayPlan.jobId):null;
console.log('RELEASE_LIVE_STATE '+JSON.stringify({date,published:!!todayRelease,plan:todayPlan?{jobId:todayPlan.jobId,runId:todayPlan.runId,lockedAt:todayPlan.lockedAt,error:todayPlan.error}:null,job:todayJob?{status:todayJob.status,error:todayJob.error,usage:todayJob.usage,facts:todayJob.facts.length,articles:todayJob.editions.reduce((n,e)=>n+e.articles.length,0),pdfs:todayJob.pdfs.length,images:Object.values(todayJob.imageStates??{}).filter(s=>s==='done').length}:null,schedule:{enabled:settings.autoEnabled,selectionTime:settings.selectionTime,publishTime:settings.publishTime}}));
if(todayJob&&!todayRelease){
 const failedQuizzes=todayJob.learningVersion?todayJob.editions.flatMap(e=>e.articles.flatMap(a=>{
  const q=todayJob.quizzes?.[quizSlot(e.edition,a.storyId)];
  return validQuiz(q,a)?[]:[{edition:e.edition,storyId:a.storyId,sourceMatches:q?.sourceHash===sourceHash(a),review:q?.review,errors:q?quizErrors(q.questions,a):['MISSING_QUIZ']}];
 })):[];
 const failedReviews=todayJob.reviews.filter(r=>r.factual_status!=='pass'||r.level_fit!=='suitable'||r.suitability!=='pass'||r.publish_recommendation!=='pass'||r.issues.some(i=>i.severity!=='minor'));
 const draftErrors=todayJob.drafts.flatMap(d=>{const errors=d.errors.filter(e=>!isLengthReminder(e));return errors.length?[{edition:d.edition,storyId:d.storyId,errors}]:[];});
 const vocabulary=todayJob.facts.flatMap(f=>{const terms=todayJob.editions.flatMap(e=>e.articles.filter(a=>a.storyId===f.story_id).flatMap(a=>a.vocabulary.map(v=>learningTermKey(v.term))));return terms.length===6&&new Set(terms).size===6?[]:[{storyId:f.story_id,terms}];});
 const schemas=todayJob.editions.flatMap(e=>{const p=editionSchema.safeParse(e);return p.success?[]:[{edition:e.edition,issues:p.error.issues}];});
 console.log('PUBLICATION_GATE_DIAGNOSTIC '+JSON.stringify({date,canPublish:canPublishWebJob(todayJob),activeStep:todayJob.activeStep,lease:todayJob.lease,reviewCount:todayJob.reviews.length,uniqueReviewCount:new Set(todayJob.reviews.map(r=>r.storyId+':'+r.edition)).size,learningVersion:todayJob.learningVersion,quizLockedAt:todayJob.quizLockedAt,failedQuizzes,failedReviews,draftErrors,vocabulary,schemas,nonGeneratedImages:todayJob.editions.flatMap(e=>e.articles.filter(a=>a.image.kind!=='generated_illustration').map(a=>({edition:e.edition,storyId:a.storyId,kind:a.image.kind})))}));
}
const fingerprint=async()=>createHash('sha256').update(JSON.stringify(await Promise.all([store.get(newsPlanKey(date)),store.get(WEB_PREFIX+'release:'+date),store.get(newsPlanKey(publishedDate)),store.get(WEB_PREFIX+'release:'+publishedDate),store.get(WEB_PREFIX+'job:'+release.jobId)]))).digest('hex');
const before=await fingerprint(),roundBefore=JSON.stringify(round);
const base='http://127.0.0.1:4352';
const server=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port','4352'],{env:{...process.env,PORT:'4352',NEXT_TELEMETRY_DISABLED:'1'},stdio:['ignore','ignore','ignore']});
let cookie='';const checks:{name:string;status:number;ms:number}[]=[],pdfs:{edition:string;mode:string;pages:number;hashMatches:boolean}[]=[];
async function request(path:string,expected:number,body?:unknown,headers:Record<string,string>={}){
 const start=Date.now(),response=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',Origin:base,...(cookie?{Cookie:cookie}:{}),...headers},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(230000)});
 checks.push({name:path.split('?')[0]+(body?' POST':' GET'),status:response.status,ms:Date.now()-start});
 if(response.status!==expected)throw Error('API_STATUS_'+response.status+'_EXPECTED_'+expected);
 return response;
}
try{
 let ready=false;for(let i=0;i<45;i++){if(server.exitCode!==null)throw Error('API_TEST_SERVER_EXITED');try{const r=await fetch(base+'/api/editorial/session',{signal:AbortSignal.timeout(1000)});if(r.ok){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,1000));}
 if(!ready)throw Error('API_TEST_SERVER_TIMEOUT');
 await request('/api/editorial/news?date='+date,401);
 const secret=process.env.EDITOR_ACTION_SECRET?.trim();if(!secret)throw Error('API_EDITOR_CONFIGURATION_MISSING');
 const login=await request('/api/editorial/session',200,{secret});cookie=login.headers.get('set-cookie')?.split(';')[0]||'';if(!cookie)throw Error('API_SESSION_NOT_SET');
 const state=await request('/api/editorial/news?date='+publishedDate,200).then(r=>r.json());if(!state.published||state.progress?.articles!==12||state.progress?.pdfs!==6)throw Error('API_PUBLISHED_STATE_MISMATCH');
 await request('/api/editorial/news?date='+date+'&diagnostics=1',200);
 await request('/api/editorial/news',422,{action:'preview',issueDate:date,id:randomUUID(),verification:true});
 await request('/api/editorial/news',403,{action:'preview',issueDate:date,id:roundId},{Origin:'https://untrusted.example'});
 const replay=await request('/api/editorial/news',200,{action:'preview',issueDate:date,id:roundId}).then(r=>r.json());
 if(replay.round.id!==roundId||replay.round.status!=='ready'||JSON.stringify(await store.get(newsRoundKey(roundId)))!==roundBefore)throw Error('API_REPLAY_CHANGED_PAID_ROUND');
 for(const edition of ['elementary','junior','senior']){
  const published=await request('/api/issues/'+publishedDate+'?edition='+edition,200).then(r=>r.json());if(published.issue?.articles?.length!==4)throw Error('API_ISSUE_ARTICLE_COUNT');
 }
 const weekly=await request('/api/weekly-vocabulary',200).then(r=>r.json());if(!Array.isArray(weekly.weeks))throw Error('API_WEEKLY_INDEX_INVALID');
 await request('/api/cron/weekly-vocabulary',401);
 for(const file of release.pdfs){
  const response=await fetch(base+'/api/issues/'+publishedDate+'/pdf?edition='+file.edition+'&mode='+file.mode,{signal:AbortSignal.timeout(60000)});
  if(!response.ok||!response.headers.get('content-type')?.includes('application/pdf'))throw Error('API_PDF_DOWNLOAD_FAILED');
  const bytes=new Uint8Array(await response.arrayBuffer()),hash=createHash('sha256').update(bytes).digest('hex'),pages=(await PDFDocument.load(bytes)).getPageCount();
  if(hash!==file.sha256||pages!==file.pages)throw Error('API_PDF_HASH_OR_PAGES_MISMATCH');
  pdfs.push({edition:file.edition,mode:file.mode,pages,hashMatches:true});
 }
 if(before!==await fingerprint())throw Error('API_CHECK_LIVE_DOCUMENT_CHANGED');
 console.log('LIVE_EDITOR_API_RESULT '+JSON.stringify({date,publishedDate,roundId,checks,pdfs,replayedWithoutModel:true,liveDocumentsUnchanged:true,realNextServer:true,realSupabase:true,browserVisual:false}));
}finally{
 server.kill('SIGTERM');await Promise.race([once(server,'exit'),new Promise(r=>setTimeout(r,3000))]);
}
