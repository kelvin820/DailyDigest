import {randomUUID} from 'node:crypto';
import {editionKeys,editions,type Edition} from '../../config/editions';
import {articleSchema,editionSchema,type ArticleView} from '../schemas/edition';
import {reviewSchema} from '../schemas/editorial';
import {hash} from '../pipeline/state.mjs';
import {publishableBodyReview,levelDifferentiationIssues} from '../pipeline/story-batch';
import {PDF_TEMPLATE_VERSION} from '../pdf/alternating-layout.mjs';
import {WEB_PREFIX,changeDocument,type DocumentStore} from './web-store';
import {jobKey,saveJob,createWebJob,canPublishWebJob,releaseKey} from './web-jobs';
import {newsPlanKey,newsRoundKey,getNewsSettings,type NewsPlan,type NewsRound,type NewsCandidate} from './news-config';
import {refreshNewsRound} from './news';
import {selectStoryMix} from './news-selection';
import type {WebJob,WebFact} from './web-types';
import {textConfiguration,textModel} from '../providers/routed-text';
import {quizSlot,type LearningQuiz} from '../learning/quiz';
import {validQuiz} from '../learning/quiz-server';

type Material={fact:WebFact;versions:Record<Edition,{article:ArticleView;review:ReturnType<typeof reviewSchema.parse>;quiz?:LearningQuiz}>};
export type StoryStock={version:number;id:string;candidate:NewsCandidate;rejectedCandidateIds?:string[];jobId:string;storyId?:string;status:'preparing'|'ready'|'failed';createdAt:string;preparedAt?:string;claimedFor?:string;material?:Material;materialHash?:string;error?:string};
type StockControl={version:number;lastStartedAt?:number;activeId?:string;roundDate?:string;roundId?:string;roundAttemptDate?:string;textRoute?:string};
const prefix=WEB_PREFIX+'story-stock:',controlKey=WEB_PREFIX+'story-stock-control';
const key=(id:string)=>prefix+id;
const current=(row:StoryStock,now:number)=>row.status==='ready'&&!!row.material&&row.materialHash===hash(row.material)&&Date.parse(row.preparedAt??row.createdAt)>now-7*86400000;

function materialFromJob(job:WebJob,storyId:string):Material{
 const fact=job.facts.find(f=>f.story_id===storyId);if(!fact)throw Error('STOCK_FACT_MISSING');
 if(fact.sensitivity!=='low')throw Error('STOCK_REQUIRES_EDITOR');
 const versions=Object.fromEntries(editionKeys.map(edition=>{
  const checkpoint=job.checkpoints[`${storyId}:${edition}:accepted:0`];
  const cached=checkpoint?.output as {article?:unknown;review?:unknown}|undefined;
  const article=job.editions.find(e=>e.edition===edition)?.articles.find(a=>a.storyId===storyId)??(checkpoint?.outputHash===hash(cached)?cached?.article:undefined);
  const review=job.reviews.find(r=>r.storyId===storyId&&r.edition===edition)??cached?.review;
  const bodyReview=review&&typeof review==='object'?Object.fromEntries(Object.entries(review).filter(([field])=>!['storyId','edition'].includes(field))):review;
  const parsed=articleSchema.parse(article),checked=reviewSchema.parse(bodyReview),image=job.imageSnapshots[edition+':'+storyId]??parsed.image;
  if(!publishableBodyReview(checked)||image.kind!=='generated_illustration')throw Error('STOCK_NOT_READY');
  const quizCheckpoint=job.checkpoints[`${storyId}:batch:quiz:0`];
  const cachedQuiz=quizCheckpoint&&quizCheckpoint.outputHash===hash(quizCheckpoint.output)?(quizCheckpoint.output as {quizzes?:Partial<Record<Edition,LearningQuiz>>}|undefined)?.quizzes?.[edition]:undefined;
  const candidateQuiz=job.quizzes?.[quizSlot(edition,storyId)]??cachedQuiz;
  const quiz=candidateQuiz&&validQuiz(candidateQuiz,parsed)?candidateQuiz:undefined;
  return [edition,{article:{...parsed,image},review:checked,...(quiz?{quiz}:{})}];
 })) as Material['versions'];
 return {fact,versions};
}

// Preserve paid work left unpublished by an ancillary failure. Published issues
// are never recycled into a later issue.
async function saveUnpublishedStock(store:DocumentStore,date:string){
 for(let offset=0;offset<3;offset++){
  const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-offset);const day=d.toISOString().slice(0,10);
  const plan=await store.get<NewsPlan>(newsPlanKey(day));if(!plan?.jobId||await store.get(releaseKey(day)))continue;
  const job=await store.get<WebJob>(jobKey(plan.jobId));if(!job||!canPublishWebJob(job))continue;
  for(const fact of job.facts){
   if(fact.sensitivity!=='low')continue;
   const candidate=job.intakeCandidates?.find(c=>'news-'+c.id.slice(0,24)===fact.story_id);if(!candidate)continue;
   const id=hash({sourceJob:job.id,storyId:fact.story_id});if(await store.get(key(id)))continue;
   const material=materialFromJob(job,fact.story_id),at=new Date().toISOString();
   await store.create(key(id),{version:1,id,candidate,jobId:job.id,storyId:fact.story_id,status:'ready',createdAt:at,preparedAt:at,material,materialHash:hash(material)} satisfies StoryStock);
  }
 }
}

export async function prepareStockStory(store:DocumentStore,date:string,now=Date.now(),services:{refresh?:typeof refreshNewsRound}={}){
 const settings=await getNewsSettings(store);if(!settings.autoEnabled)return {skip:'disabled'};
 await saveUnpublishedStock(store,date);
 const rows=await store.list<StoryStock>(prefix),control=await store.get<StockControl>(controlKey);
 const primary=textConfiguration().primary,textRoute=hash({primary,writer:textModel('write'),selector:textModel('select')});
 const routeChanged=(value:StockControl)=>value.textRoute!==textRoute&&(!!value.textRoute||primary==='google');
 if(rows.filter(r=>!r.claimedFor&&current(r,now)).length>=8)return {skip:'stock_full'};
 if(control?.activeId){
  const active=await store.get<StoryStock>(key(control.activeId));
  if(active?.status==='preparing'){
   const job=await store.get<WebJob>(jobKey(active.jobId),['status','error','updatedAt','lease']);
   if(job?.status==='needs_review'){await finishStockStory(store,active.id);return {skip:'completed_story_recovered'};}
   if(job&&job.status!=='needs_attention'&&(Date.parse(job.updatedAt)>now-3*3600000||job.lease&&job.lease.expiresAt>now))return {skip:'story_in_progress'};
   await changeDocument<StoryStock>(store,key(active.id),()=>active,r=>{r.status='failed';r.error=job?.error??'STOCK_PROGRESS_STALE';});
  }
 }
 if(control?.lastStartedAt&&now-control.lastStartedAt<3*3600000&&!routeChanged(control))return {skip:'spacing'};
 await changeDocument<StockControl>(store,controlKey,()=>({version:0}),c=>{
  if(c.lastStartedAt&&now-c.lastStartedAt<3*3600000&&!routeChanged(c))throw Error('STOCK_ALREADY_CLAIMED');c.lastStartedAt=now;c.textRoute=textRoute;delete c.activeId;
 });
 // Reuse a recent failed stock job whose three-level text already passed
 // review and only needs its shared illustration, avoiding duplicate text calls.
 const resumable=[...rows].filter(r=>r.status==='failed'&&!r.claimedFor&&Date.parse(r.createdAt)>now-48*3600000&&!['BUDGET_EXCEEDED','IMAGE_BUDGET_EXCEEDED','USAGE_RECONCILIATION_REQUIRED'].includes(r.error??'')).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 for(const item of resumable){
  const job=await store.get<WebJob>(jobKey(item.jobId));
  if(!job?.storyPrepared||job.activeStep||job.lease&&job.lease.expiresAt>now)continue;
  for(const [slot,state] of Object.entries(job.imageStates??{}))if(state!=='done')delete job.imageStates![slot];
  delete job.imageAttempts;delete job.imageErrors;delete job.imageRetryAt;delete job.waitUntil;
  job.status='pending';job.error=null;job.events.push({at:new Date(now).toISOString(),message:'保留已完成三版稿件，僅補做故事配圖'});
  await saveJob(store,job);
  await changeDocument<StoryStock>(store,key(item.id),()=>item,r=>{r.status='preparing';delete r.error;});
  await changeDocument<StockControl>(store,controlKey,()=>({version:0}),c=>{c.activeId=item.id;});
  return {id:item.jobId};
 }
 const plan=await store.get<NewsPlan>(newsPlanKey(date));
 let round=control?.roundDate===date&&control.roundId?await store.get<NewsRound>(newsRoundKey(control.roundId)):plan?.roundId?await store.get<NewsRound>(newsRoundKey(plan.roundId)):null;
 if(!round||round.status!=='ready'||round.issueDate!==date){
  if(control?.roundAttemptDate===date&&!routeChanged(control))return {skip:'research_already_attempted'};
  await changeDocument<StockControl>(store,controlKey,()=>({version:0}),c=>{c.roundAttemptDate=date;});
  round=await (services.refresh??refreshNewsRound)(store,date,randomUUID(),{preview:true,maxModelRequests:4,liveBudget:true,compact:true});
 }
 await changeDocument<StockControl>(store,controlKey,()=>({version:0}),c=>{c.roundDate=date;c.roundId=round!.id;});
 const used=new Set(rows.flatMap(r=>[r.candidate.id,...r.rejectedCandidateIds??[]]));
 for(let offset=0;offset<7;offset++){
  const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-offset);
  const release=await store.get<{editions:{articles:{storyId:string}[]}[]}>(releaseKey(d.toISOString().slice(0,10)),['editions']);
  for(const a of release?.editions.flatMap(e=>e.articles)??[])for(const c of round.candidates)if(a.storyId==='news-'+c.id.slice(0,24))used.add(c.id);
 }
 const seenEvents=new Set(rows.map(r=>r.candidate.eventKey).filter(Boolean));
 const ordered=[...round.recommendedIds.flatMap(id=>round!.candidates.find(c=>c.id===id)??[]),...round.candidates];
 const candidate=ordered.find(c=>!used.has(c.id)&&(!c.eventKey||!seenEvents.has(c.eventKey)));
 if(!candidate)return {skip:'no_unused_story'};
 const ids=[candidate.id,...round.candidates.filter(c=>c.id!==candidate.id).map(c=>c.id)].slice(0,4);if(ids.length!==4)return {skip:'not_enough_sources'};
 const id=randomUUID(),job=await createWebJob(store,id,{kind:'news',issueDate:date,roundId:round.id,sourceIds:ids,direction:settings.direction,imageGeneration:true,autoSelect:true,learningVersion:'quiz-v1'});
 job.storyStock={id,candidateId:candidate.id};job.writingMode='story-batch-v1';job.textProvider=textConfiguration().primary;await saveJob(store,job);
 const stock:StoryStock={version:1,id,jobId:id,candidate,status:'preparing',createdAt:new Date(now).toISOString()};await store.create(key(id),stock);
 await changeDocument<StockControl>(store,controlKey,()=>({version:0}),c=>{c.activeId=id;});return {id};
}

export async function finishStockStory(store:DocumentStore,id:string,error?:string){
 const stock=await store.get<StoryStock>(key(id)),job=await store.get<WebJob>(jobKey(id));if(!stock||!job)throw Error('STOCK_MISSING');
 let material:Material|undefined;
 if(!error)try{material=materialFromJob(job,job.facts[0]?.story_id);}catch{error='STOCK_NOT_READY';}
 await changeDocument<StoryStock>(store,key(id),()=>stock,r=>{
  r.rejectedCandidateIds=job.rejectedNewsIds??[];
  if(material){const candidate=job.intakeCandidates?.find(c=>'news-'+c.id.slice(0,24)===material!.fact.story_id);if(candidate)r.candidate=candidate;r.status='ready';r.storyId=material.fact.story_id;r.material=material;r.materialHash=hash(material);r.preparedAt=new Date().toISOString();delete r.error;}
  else{r.status='failed';r.error=error??'STOCK_GENERATION_FAILED';}
 });
 await changeDocument<StockControl>(store,controlKey,()=>({version:0}),c=>{if(c.activeId===id)delete c.activeId;});
 return {status:material?'ready':'failed',articles:material?3:0,images:material?3:0,modelResponses:job.usage.calls,error};
}

export async function claimPreparedStories(store:DocumentStore,date:string,now=Date.now()){
 const claimKey=WEB_PREFIX+'story-stock-claim:'+date;
 let claim=await store.get<{version:number;ids:string[];jobId:string;roundId:string}>(claimKey);
 if(claim?.jobId){const existing=await store.get<WebJob>(jobKey(claim.jobId),['editions']);if(existing?.editions.length===3)return claim.jobId;}
 let rows=await store.list<StoryStock>(prefix);
 if(!claim){
  const recentlyPublished=new Set<string>();
  for(let offset=0;offset<7;offset++){
   const d=new Date(date+'T00:00:00Z');d.setUTCDate(d.getUTCDate()-offset);
   const release=await store.get<{editions:{articles:{storyId:string}[]}[]}>(releaseKey(d.toISOString().slice(0,10)),['editions']);
   for(const a of release?.editions?.[0]?.articles??[])recentlyPublished.add(a.storyId);
  }
  const pool=rows.filter(r=>{
   if(r.claimedFor||!current(r,now)||recentlyPublished.has(r.storyId??('news-'+r.candidate.id.slice(0,24))))return false;
   const v=r.material?.versions;
   return !!v&&Object.keys(levelDifferentiationIssues({elementary:v.elementary.article,junior:v.junior.article,senior:v.senior.article},false)).length===0;
  });if(pool.length<4)return;
  const selected=selectStoryMix(pool.map(r=>r.candidate),date);if(selected.length!==4)return;
  const ids=selected.map(c=>pool.find(r=>r.candidate.id===c.id)!.id);
  await store.create(claimKey,{version:1,ids,jobId:randomUUID(),roundId:randomUUID()});claim=await store.get(claimKey);
 }
 if(!claim)throw Error('STOCK_CLAIM_MISSING');
 for(const id of claim.ids)await changeDocument<StoryStock>(store,key(id),()=>{throw Error('STOCK_MISSING');},r=>{if(r.claimedFor&&r.claimedFor!==date)throw Error('STOCK_CLAIM_CONFLICT');r.claimedFor=date;});
 rows=await Promise.all(claim.ids.map(async id=>(await store.get<StoryStock>(key(id)))!));
 if(rows.some(r=>!r.material||r.materialHash!==hash(r.material)))throw Error('STOCK_INTEGRITY_FAILED');
 const settings=await getNewsSettings(store),roundId=claim.roundId,jobId=claim.jobId;
 const round:NewsRound={version:1,id:roundId,issueDate:date,createdAt:new Date(now).toISOString(),settings,status:'ready',candidates:rows.map(r=>r.candidate),recommendedIds:rows.map(r=>r.candidate.id),failures:[],usage:{calls:0,inputTokens:0,outputTokens:0},selectionAudit:rows.map(r=>({id:r.candidate.id,selected:true,reason:'已完成三程度文章及配圖的備稿；準備於 '+r.preparedAt}))};
 await store.create(newsRoundKey(roundId),round);
 const job=await createWebJob(store,jobId,{kind:'news',issueDate:date,roundId,sourceIds:round.recommendedIds,direction:settings.direction,imageGeneration:true,autoSelect:true});
 job.facts=rows.map(r=>structuredClone(r.material!.fact));job.reviews=[];const assembledQuizzes:Record<string,LearningQuiz>={};job.editions=editionKeys.map(edition=>{
  const articles=rows.map((r,index)=>{
   const {article,review,quiz}=structuredClone(r.material!.versions[edition]);job.reviews.push({...review,storyId:article.storyId,edition});
   job.imageSnapshots[edition+':'+article.storyId]=article.image;job.imageStates![edition+':'+article.storyId]='done';
   const numbered={...article,order:index+1};
   if(quiz&&validQuiz(quiz,numbered))assembledQuizzes[quizSlot(edition,article.storyId)]=quiz;
   return numbered;
  });
  return editionSchema.parse({schemaVersion:'1.0',issueDate:date,revision:job.revision,edition,targetCefr:editions[edition].cefr,templateVersion:PDF_TEMPLATE_VERSION,storyCount:4,publishedAt:null,isDemo:false,reviewCopy:true,lengthPolicy:'advisory',readingRules:{min:editions[edition].min,max:editions[edition].max,avg:editions[edition].avg,maxSentence:editions[edition].sentenceMax},articles});
 });
 if(Object.keys(assembledQuizzes).length){job.learningVersion='quiz-v1';job.quizzes=assembledQuizzes;}
 job.status='needs_review';job.events.push({at:new Date().toISOString(),message:'四篇備稿已組成本期十二篇文章；沿用配圖，不再呼叫模型'});try{await saveJob(store,job);}catch(e){const saved=await store.get<WebJob>(jobKey(jobId));if(saved?.editions.length!==3)throw e;}
 await changeDocument(store,claimKey,()=>({version:0,ids:claim!.ids,jobId}),c=>{c.jobId=jobId;});
 return jobId;
}

export async function storyStockSummary(store:DocumentStore){
 const rows=await store.list<StoryStock>(prefix,['id','candidate','status','createdAt','preparedAt','claimedFor','error']);
 return {ready:rows.filter(r=>r.status==='ready'&&!r.claimedFor).length,preparing:rows.filter(r=>r.status==='preparing').length,failed:rows.filter(r=>r.status==='failed').length,items:rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,12).map(r=>({id:r.id,title:r.candidate.titleZh??r.candidate.title,status:r.status,preparedAt:r.preparedAt,claimedFor:r.claimedFor}))};
}
