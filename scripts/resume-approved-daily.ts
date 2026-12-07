// One-time owner-approved recovery via the normal authenticated production API.
// Credentials stay inside Vercel; paper assets are checked for immutability.
import {databaseConfiguration,documentStore,WEB_PREFIX} from '../lib/editorial/web-store';
import {jobFingerprint} from '../lib/editorial/web-jobs';
import {newsPlanKey,type NewsPlan} from '../lib/editorial/news-config';
import type {WebJob,WebRelease} from '../lib/editorial/web-types';
import {quizzesReady} from '../lib/editorial/learning-quizzes';
const date=process.env.DD_APPROVED_DAILY_RECOVERY;
if(!date||!['2026-12-06','2026-12-07'].includes(date)||process.env.VERCEL_ENV!=='production')throw Error('EXPLICIT_APPROVED_RECOVERY_REQUIRED');
const config=databaseConfiguration();if(config.source!=='marketplace'||new URL(config.url||'').hostname!=='oaeihtxvtljnpzuxqtvc.supabase.co')throw Error('RECOVERY_PROJECT_MISMATCH');
const id=date==='2026-12-06'?'23fa1637-e626-4597-ba98-2a19e94c40ad':'f191bf82-e471-4444-8e43-36d02c66e7c2',base='https://daily-digest-wine-two.vercel.app',store=documentStore();
const plan=await store.get<NewsPlan>(newsPlanKey(date)),job=await store.get<WebJob>(WEB_PREFIX+'job:'+id);
if(plan?.jobId!==id||!job||job.issueDate!==date||job.facts.length!==4||date==='2026-12-06'&&(job.editions.length!==3||job.pdfs.length!==6))throw Error('RECOVERY_JOB_MISMATCH');
const completePaper=job.editions.length===3,before=jobFingerprint(job),paid=Object.entries(job.checkpoints).filter(([,v])=>v.status==='success').map(([key,v])=>({key,inputHash:v.inputHash,outputHash:v.outputHash})),prior=await store.get<WebRelease>(WEB_PREFIX+'release:'+date);
let cookie='';
async function post(path:string,body:unknown){
 const r=await fetch(base+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:base,...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
 if(!r.ok)throw Error('RECOVERY_API_STATUS_'+r.status);return r;
}
if(!prior){
 const secret=process.env.EDITOR_ACTION_SECRET?.trim();if(!secret)throw Error('EDITOR_CONFIGURATION_REQUIRED');
 const login=await post('/api/editorial/session',{secret});cookie=login.headers.get('set-cookie')?.split(';')[0]||'';if(!cookie)throw Error('RECOVERY_SESSION_MISSING');
 const response=await post('/api/editorial/setup',{action:'resume-daily',issueDate:date}),result=await response.json();
 if(result.id!==id||result.selectionPreserved!==true)throw Error('RECOVERY_SELECTION_CHANGED');
 console.log('APPROVED_DAILY_RESUMED '+JSON.stringify({date,id,runId:result.runId,existingPaperFingerprint:before}));
}
const end=Date.now()+600000;let last='';
while(Date.now()<end){
 const [current,release,currentPlan]=await Promise.all([store.get<WebJob>(WEB_PREFIX+'job:'+id),store.get<WebRelease>(WEB_PREFIX+'release:'+date),store.get<NewsPlan>(newsPlanKey(date))]);
 if(!current||completePaper&&jobFingerprint(current)!==before||paid.some(p=>current.checkpoints[p.key]?.inputHash!==p.inputHash||current.checkpoints[p.key]?.outputHash!==p.outputHash))throw Error('RECOVERY_PAID_CONTENT_CHANGED');
 const state={date,status:current.status,error:current.error,ready:quizzesReady(current),articles:current.editions.reduce((n,e)=>n+e.articles.length,0),pdfs:current.pdfs.length,modelRecoveries:current.modelRecoveryCounts??{},repairAttempts:current.quizRepairAttempts??{},published:!!release,planError:currentPlan?.error??null};
 if(JSON.stringify(state)!==last){console.log('APPROVED_DAILY_PROGRESS '+JSON.stringify(state));last=JSON.stringify(state);}
 if(release){
  if(release.jobId!==id||release.approvalMethod!=='scheduled_auto'||release.pdfs.length!==6)throw Error('RECOVERY_RELEASE_MISMATCH');
  console.log('APPROVED_DAILY_RELEASED '+JSON.stringify({date,id,releasedAt:release.releasedAt,approvalMethod:release.approvalMethod,articles:12,images:12,pdfs:release.pdfs.length,...(completePaper?{paperUnchanged:true}:{}),paidCheckpointsUnchanged:paid.length,quizzesReady:quizzesReady(current),modelRoutes:current.modelRoutes,usage:current.usage}));break;
 }
 if(current.status==='needs_attention'||currentPlan?.error&&currentPlan.error!==plan.error)throw Error('RECOVERY_STOPPED_FOR_REVIEW');
 await new Promise(r=>setTimeout(r,15000));
}
if(!await store.get<WebRelease>(WEB_PREFIX+'release:'+date))throw Error('RECOVERY_WAIT_LIMIT');
