import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {getNewsSettings,newsPlanKey,newsRoundKey,emptyNewsPlan,scheduleTimes,type NewsPlan,type NewsRound} from './news-config';
import {refreshNewsRound,selectNews} from './news';
import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';
import {createWebJob,jobKey,releaseKey,jobFingerprint,canPublishWebJob,publishWebJob} from './web-jobs';
import type {WebJob,WebRelease,WebPdf} from './web-types';
import {authorizedBackfill} from './backfill';
import {selectStoryMix} from './news-selection';
import {claimPreparedStories} from './story-stock';
import {hash} from '../pipeline/state.mjs';
import {isPublicationDate,preparationLeadDays} from '../../config/publication-cadence.mjs';
export async function scheduledPlan(store:DocumentStore,date:string){
 z.iso.date().parse(date);const settings=await getNewsSettings(store);
 const times=scheduleTimes(date,settings.publishTime,settings.selectionTime);
 const lead=preparationLeadDays(date)*86400000,prepareAt=new Date(Date.parse(times.prepareAt)-lead).toISOString();
 return {enabled:settings.autoEnabled&&isPublicationDate(date),...times,prepareAt,researchAt:new Date(Math.max(Date.parse(date+'T00:00:00+08:00')-lead,Date.parse(prepareAt)-150*60000)).toISOString()};
}
export async function researchScheduledNews(store:DocumentStore,date:string){
 const settings=await getNewsSettings(store);if(!settings.autoEnabled||!isPublicationDate(date)||await store.get(releaseKey(date)))return;
 const plan=await store.get<NewsPlan>(newsPlanKey(date));if(plan?.jobId||plan?.selectedBy==='manual'&&plan.selectedIds.length===4)return;
 const round=plan?.roundId?await store.get<NewsRound>(newsRoundKey(plan.roundId)):null;
 if(round?.status==='ready'&&round.issueDate===date&&hash(round.settings)===hash(settings)&&Date.now()-Date.parse(round.createdAt)<6*3600000)return;
 await refreshNewsRound(store,date,randomUUID(),{compact:true});
}
type PreparedJob={skip:true}|{skip:false;id:string};
type WaitingStock={skip:false;waitingForStock:true;waitUntil:number};
export function prepareScheduledJob(store:DocumentStore,date:string,options:{refresh?:typeof refreshNewsRound;waitForStock:true;skipStock?:boolean}):Promise<PreparedJob|WaitingStock>;
export function prepareScheduledJob(store:DocumentStore,date:string,options?:{refresh?:typeof refreshNewsRound;waitForStock?:false;skipStock?:boolean}):Promise<PreparedJob>;
export async function prepareScheduledJob(store:DocumentStore,date:string,options:{refresh?:typeof refreshNewsRound;waitForStock?:boolean;skipStock?:boolean}={}):Promise<PreparedJob|WaitingStock>{
 const settings=await getNewsSettings(store);if(!settings.autoEnabled||!isPublicationDate(date))return {skip:true as const};
 if(await store.get<WebRelease>(releaseKey(date)))return {skip:true as const};
 let plan=await store.get<NewsPlan>(newsPlanKey(date));
 if(plan?.jobId){const job=await store.get<WebJob>(jobKey(plan.jobId));if(job){await changeDocument<NewsPlan>(store,newsPlanKey(date),()=>emptyNewsPlan(date),p=>{p.lockedAt=new Date().toISOString();});return {skip:false as const,id:job.id};}}
 if(!options.skipStock&&plan?.selectedBy!=='manual'){const stocked=await claimPreparedStories(store,date);if(stocked){const job=(await store.get<WebJob>(jobKey(stocked)))!;await changeDocument<NewsPlan>(store,newsPlanKey(date),()=>emptyNewsPlan(date),p=>{p.jobId=stocked;p.roundId=job.input.kind==='news'?job.input.roundId:null;p.selectedIds=job.input.kind==='news'?job.input.sourceIds:[];p.selectedBy='llm';p.lockedAt=new Date().toISOString();p.updatedAt=new Date().toISOString();p.error=null;});return {skip:false as const,id:stocked};}}
 const deadline=Date.parse(date+'T'+settings.publishTime+':00+08:00');
 if(!options.skipStock&&options.waitForStock&&Date.now()<deadline-2*3600000&&!(plan?.selectedBy==='manual'&&plan.selectedIds.length===4))return {skip:false as const,waitingForStock:true as const,waitUntil:Math.min(Date.now()+3600000,deadline-2*3600000)};
 let round=plan?.roundId?await store.get<NewsRound>(newsRoundKey(plan.roundId)):null;
 const manual=!!round&&round.status==='ready'&&plan?.roundId===round.id&&plan.selectedBy==='manual'&&plan.selectedIds.length===4;
 const reusable=round?.status==='ready'&&round.issueDate===date&&round.recommendedIds.length===4&&hash(round.settings)===hash(settings)&&Date.now()-Date.parse(round.createdAt)<6*3600000;
 if(!manual&&!reusable){
  const stockControl=options.skipStock?null:await store.get<{roundId?:string}>(WEB_PREFIX+'story-stock-control');
  const stockRound=stockControl?.roundId?await store.get<NewsRound>(newsRoundKey(stockControl.roundId)):null;
  if(stockRound?.status==='ready'&&stockRound.recommendedIds.length===4&&hash(stockRound.settings)===hash(settings)&&Date.now()-Date.parse(stockRound.createdAt)<24*3600000){
   const reusedId=randomUUID(),cloned:NewsRound={...structuredClone(stockRound),version:1,id:reusedId,purpose:'publication',issueDate:date,usage:{calls:0,inputTokens:0,outputTokens:0}};
   await store.create(newsRoundKey(reusedId),cloned);round=cloned;
  }else{round=await (options.refresh??refreshNewsRound)(store,date,randomUUID(),{compact:true});plan=await store.get<NewsPlan>(newsPlanKey(date));}
 }
 if(!round)throw Error('NEWS_POOL_TOO_SMALL');
 const ids=manual?plan!.selectedIds:selectStoryMix(round.candidates,date,plan?.selectedBy==='manual'?plan.selectedIds:[]).map(c=>c.id);
 if(ids.length!==4)throw Error('NEWS_POOL_TOO_SMALL');
 await selectNews(store,date,round.id,ids,manual?'manual':'llm');
 const id=randomUUID();await createWebJob(store,id,{kind:'news',issueDate:date,roundId:round.id,sourceIds:ids,direction:settings.direction,imageGeneration:true,autoSelect:!manual,learningVersion:'quiz-v1'});
 await changeDocument<NewsPlan>(store,newsPlanKey(date),()=>emptyNewsPlan(date),p=>{p.jobId=id;p.lockedAt=new Date().toISOString();p.updatedAt=new Date().toISOString();p.error=null;});
 return {skip:false as const,id};
}
export async function recordNewsFailure(store:DocumentStore,date:string,code:string){await changeDocument<NewsPlan>(store,newsPlanKey(date),()=>emptyNewsPlan(date),p=>{p.error=code;p.updatedAt=new Date().toISOString();});}
export async function publishScheduledJob(store:DocumentStore,id:string,publication:{pdfs:WebPdf[];releasedAt:string;fingerprint:string}){
 const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(job.campaignId)await authorizedBackfill(store,job.campaignId,job.issueDate);
 else if(!(await getNewsSettings(store)).autoEnabled||!isPublicationDate(job.issueDate))throw Error('AUTO_PUBLICATION_DISABLED');
 const old=await store.get<WebRelease>(releaseKey(job.issueDate));if(old?.jobId===id||old&&!job.campaignId)return old;
 if(jobFingerprint(job)!==publication.fingerprint)throw Error('REVIEW_VERSION_CHANGED');
 if(job.facts.some(f=>f.sensitivity!=='low')||!canPublishWebJob(job))throw Error('PUBLICATION_CHECKS_FAILED');
 const release=await publishWebJob(store,id,jobFingerprint(job),true,{...publication,approvalMethod:'scheduled_auto'});
 const plan=await store.get<NewsPlan>(newsPlanKey(job.issueDate));if(plan?.jobId===id)await changeDocument<NewsPlan>(store,newsPlanKey(job.issueDate),()=>plan,p=>{p.error=null;p.updatedAt=new Date().toISOString();});return release;
}
