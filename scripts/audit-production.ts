import {documentStore,databaseConfiguration} from '../lib/editorial/web-store';
import {newsPlanKey,newsRoundKey,type NewsPlan,type NewsRound} from '../lib/editorial/news-config';
import {scheduledPlan} from '../lib/editorial/news-schedule';
import {jobKey,canPublishWebJob} from '../lib/editorial/web-jobs';
import {quizSlot} from '../lib/learning/quiz';
import {validQuiz} from '../lib/learning/quiz-server';
import {publicationStatus} from '../lib/editorial/publication-status';
import type {WebJob} from '../lib/editorial/web-types';
import {taipeiDate} from '../lib/content/metrics';
import {nextPublicationDate} from '../config/publication-cadence.mjs';
import {storyStockSummary} from '../lib/editorial/story-stock';
if(process.env.DD_PRODUCTION_AUDIT!=='1'||process.env.VERCEL_ENV!=='production')throw Error('EXPLICIT_PRODUCTION_AUDIT_REQUIRED');
const config=databaseConfiguration();if(new URL(config.url||'').hostname!=='oaeihtxvtljnpzuxqtvc.supabase.co')throw Error('AUDIT_PROJECT_MISMATCH');
const store=documentStore(),date=taipeiDate();
for(const day of [...new Set([date,nextPublicationDate(date)])]){
 const plan=await store.get<NewsPlan>(newsPlanKey(day)),round=plan?.roundId?await store.get<NewsRound>(newsRoundKey(plan.roundId)):null;
 const job=plan?.jobId?await store.get<WebJob>(jobKey(plan.jobId)):null;
 const children=job?await Promise.all(Object.values(job.storyTasks??{}).map(id=>store.get<WebJob>(jobKey(id)))):[];
 const metrics=[...(job?.modelAttempts??[]),...children.flatMap(c=>c?.modelAttempts??[])];
 const purposes=[...new Set(metrics.map(m=>m.purpose))].map(purpose=>{const entries=metrics.filter(m=>m.purpose===purpose);return {purpose,attempts:entries.length,failures:entries.filter(m=>m.status==='failed').length,ms:entries.reduce((n,m)=>n+(m.endedAt?Date.parse(m.endedAt)-Date.parse(m.startedAt):0),0)};});
 console.log('PRODUCTION_AUDIT '+JSON.stringify({day,plan:plan?{runId:plan.runId,jobId:plan.jobId,workflowAttempt:plan.workflowAttempt}:null,stock:await storyStockSummary(store),schedule:await scheduledPlan(store,day),status:await publicationStatus(store,day),round:round?{id:round.id,candidates:round.candidates.length,audit:round.selectionAudit}:null,job:job?{status:job.status,error:job.error,canPublish:canPublishWebJob(job),articles:job.editions.reduce((n,e)=>n+e.articles.length,0),pdfs:job.pdfs.length,invalidQuizzes:job.editions.flatMap(e=>e.articles.filter(a=>!validQuiz(job.quizzes?.[quizSlot(e.edition,a.storyId)],a))).length,usage:job.usage,replacements:job.storyReplacements,purposes}:null,models:{selector:process.env.SELECTOR_MODEL,writer:process.env.WRITER_MODEL,fallback:process.env.GEMINI_FALLBACK_MODEL}}));
}
