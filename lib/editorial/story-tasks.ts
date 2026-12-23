import {hash} from '../pipeline/state.mjs';
import {jobKey,saveJob} from './web-jobs';
import type {DocumentStore} from './web-store';
import type {WebJob} from './web-types';
import {completedArticleCount} from './article-progress';

function taskId(parent:string,story:string){const h=hash({parent,story});return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);}

export async function prepareStoryTasks(store:DocumentStore,id:string){
 const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(job.storyTask||job.input.kind!=='news'||!job.input.autoSelect||job.campaignId||job.facts.length!==4||job.editions.length||job.activeStep||job.status==='needs_attention')return null;
 const ids:string[]=[];job.storyTasks??={};
 for(const fact of job.facts){
  const childId=job.storyTasks[fact.story_id]??taskId(id,fact.story_id),existing=await store.get<WebJob>(jobKey(childId));
  if(!existing){
   const child:WebJob={...structuredClone(job),id:childId,version:1,status:'pending',error:null,lease:null,activeStep:null,storyTask:{parentId:id,storyId:fact.story_id},storyTasks:undefined,storyTaskUsage:undefined,storyPrepared:false,storyReplacements:undefined,modelAttempts:[],modelRecoveryCounts:{},modelRoutes:{},usage:{calls:0,inputTokens:0,outputTokens:0},checkpoints:{},imageSnapshots:{},imageStates:{},imageAttempts:{},imageErrors:{},imageRetryAt:{},pdfs:[],editions:[],reviews:[],quizzes:undefined,events:[],createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
   // Existing paid article checkpoints can be reused when upgrading a live job.
   for(const [key,value] of Object.entries(job.checkpoints))if(key.startsWith(fact.story_id+':'))child.checkpoints[key]=structuredClone(value);
   await store.create(jobKey(childId),child);
  }else if(existing.storyTask?.parentId!==id||existing.storyTask.storyId!==fact.story_id)throw Error('STORY_TASK_IDENTITY_CHANGED');
  job.storyTasks[fact.story_id]=childId;ids.push(childId);
 }
 await saveJob(store,job);return ids;
}

export async function collectStoryTasks(store:DocumentStore,id:string){
 const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 const children=await Promise.all(job.facts.map(f=>store.get<WebJob>(jobKey(job.storyTasks![f.story_id]))));
 if(children.some(c=>!c))throw Error('STORY_TASK_MISSING');
 job.storyTaskUsage??={};let failure:WebJob|undefined;
 for(const child of children as WebJob[]){
  const old=job.storyTaskUsage[child.id]??{calls:0,inputTokens:0,outputTokens:0};
  for(const key of ['calls','inputTokens','outputTokens'] as const)job.usage[key]+=child.usage[key]-old[key];
  job.storyTaskUsage[child.id]=structuredClone(child.usage);
  for(const [key,value] of Object.entries(child.checkpoints)){
   if(key.startsWith('archived:'))continue;
   if(value.outputHash!==hash(value.output))throw Error('CHECKPOINT_CHANGED');
   job.checkpoints[key]=structuredClone(value);
  }
  Object.assign(job.imageSnapshots,child.imageSnapshots);Object.assign(job.imageStates??={},child.imageStates);
  if(child.quizzes&&Object.keys(child.quizzes).length){job.quizzes={...job.quizzes,...child.quizzes};job.learningVersion??='quiz-v1';}
  if(child.status!=='needs_review'){
   // A network/usage blocker takes precedence over an editorial replacement.
   if(!failure||!child.error?.startsWith('NEEDS_REVIEW:'))failure=child;
  }
 }
 if(failure){job.status='needs_attention';job.error=failure.error??'STORY_TASK_INCOMPLETE';}
 else{job.status='pending';job.error=null;job.storyTaskCollection=hash(job.facts.map(f=>f.story_id));}
 job.events.push({at:new Date().toISOString(),message:failure?'獨立故事需要恢復：'+job.error:'四則獨立故事與十二張配圖已保存，開始組版'});
 await saveJob(store,job);return {status:job.status,error:job.error};
}

export async function storyProgress(store:DocumentStore,job:Pick<WebJob,'facts'|'storyTasks'>){
 const children=await Promise.all(job.facts.map(async fact=>({fact,child:job.storyTasks?.[fact.story_id]?await store.get<WebJob>(jobKey(job.storyTasks[fact.story_id]),['checkpoints','imageStates']):null})));
 return children.reduce((total,{fact,child})=>({articles:total.articles+(child?completedArticleCount({facts:[fact],editions:[],checkpoints:child.checkpoints}):0),imagesDone:total.imagesDone+Object.values(child?.imageStates??{}).filter(s=>s==='done').length,imagesFailed:total.imagesFailed+Object.values(child?.imageStates??{}).filter(s=>s==='failed').length}),{articles:0,imagesDone:0,imagesFailed:0});
}
