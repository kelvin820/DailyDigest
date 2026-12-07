import {documentStore,databaseConfiguration,WEB_PREFIX} from '../lib/editorial/web-store';
import {newsPlanKey,getNewsSettings,newsRoundKey,type NewsPlan,type NewsRound} from '../lib/editorial/news-config';
import {jobKey,releaseKey,canPublishWebJob} from '../lib/editorial/web-jobs';
import type {WebJob,WebRelease} from '../lib/editorial/web-types';
import {quizSlot,quizErrors} from '../lib/learning/quiz';
import {validQuiz} from '../lib/learning/quiz-server';
const cfg=databaseConfiguration();if(cfg.source!=='marketplace'||new URL(cfg.url||'').hostname!=='oaeihtxvtljnpzuxqtvc.supabase.co')throw Error('AUDIT_PROJECT_MISMATCH');
const store=documentStore(),date='2026-12-07',plan=await store.get<NewsPlan>(newsPlanKey(date)),settings=await getNewsSettings(store);
const job=plan?.jobId?await store.get<WebJob>(jobKey(plan.jobId)):null,release=await store.get<WebRelease>(releaseKey(date)),round=plan?.roundId?await store.get<NewsRound>(newsRoundKey(plan.roundId)):null;
console.log(JSON.stringify({date,published:!!release,plan,settings,round:round?{id:round.id,status:round.status,error:round.error,stage:round.stage,createdAt:round.createdAt,usage:round.usage,failures:round.failures,candidates:round.candidates.length}:null,job:job?{id:job.id,status:job.status,error:job.error,model:job.model,reviewerModel:job.reviewerModel,activeStep:job.activeStep,lease:job.lease,workflowRunId:job.workflowRunId,facts:job.facts.length,articles:job.editions.reduce((n,e)=>n+e.articles.length,0),pdfs:job.pdfs.length,completedArticleCheckpoints:Object.keys(job.checkpoints).filter(k=>k.includes(':accepted:')).length,modelRoutes:job.modelRoutes,images:job.imageStates,canPublish:canPublishWebJob(job),usage:job.usage,events:job.events.slice(-18),quizRepairAttempts:job.quizRepairAttempts,quizFailures:job.editions.flatMap(e=>e.articles.flatMap(a=>{const q=job.quizzes?.[quizSlot(e.edition,a.storyId)];return q&&!validQuiz(q,a)?[{edition:e.edition,storyId:a.storyId,review:q.review,errors:quizErrors(q.questions,a)}]:[];}))}:null},null,2));
if(process.env.DD_AUDIT_POLL==='1'&&job){
 let previous='';for(let i=0;i<40;i++){
  const [current,issue,p]=await Promise.all([store.get<WebJob>(jobKey(job.id),['status','error','imageStates','imageErrors','imageRetryAt','pdfs','usage','events']),store.get<WebRelease>(releaseKey(date),['jobId','releasedAt']),store.get<NewsPlan>(newsPlanKey(date),['error'])]);
  const summary={date,status:current?.status,error:current?.error,images:current?.imageStates,imageErrors:current?.imageErrors,imageRetryAt:current?.imageRetryAt,pdfs:current?.pdfs.length,usage:current?.usage,lastEvents:current?.events.slice(-3),published:!!issue,releasedAt:issue?.releasedAt,planError:p?.error};
  const value=JSON.stringify(summary);if(value!==previous){console.log('PUBLICATION_PROGRESS '+value);previous=value;}
  if(issue||current?.status==='needs_attention')break;await new Promise(r=>setTimeout(r,15000));
 }
}

