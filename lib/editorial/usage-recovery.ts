import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';
import {campaignKey,type BackfillCampaign} from './backfill';
import {jobKey,saveJob} from './web-jobs';
import type {WebJob} from './web-types';
import {hash} from '../pipeline/state.mjs';
import {randomUUID} from 'node:crypto';
import {taipeiDate} from '../content/metrics';
type Usage={version:number;calls:number;tokens:number;spent:number;reservations:{id:string;jobId:string;status:string;tokens:number;cost:number;at:string;acknowledgedAt?:string;acknowledgement?:{notes:string;actor:string}}[]};
export const transientModelError=(error:string|null)=>!!error&&/^(MODEL_TIMEOUT_OR_NETWORK|MODEL_HTTP_(?:408|500|502|503|504))$/.test(error);
// Called only by the authenticated owner resume action after a configuration change.
export async function resumeBudgetBlockedWebJob(store:DocumentStore,id:string){
 const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(job.status!=='needs_attention'||job.error!=='BUDGET_EXCEEDED'||job.campaignId||job.lease&&job.lease.expiresAt>Date.now())return job;
 const day=job.activeUsageDay??taipeiDate(new Date(job.updatedAt)),ledger=await store.get<Usage>(WEB_PREFIX+'usage:'+day);
 if(!ledger||ledger.reservations.some(r=>r.jobId===id&&(r.status==='reserved'||r.status==='unknown'&&!r.acknowledgedAt)))return job;
 const limit=(key:string,fallback:number)=>Number(process.env[key])>0?Number(process.env[key]):fallback;
 if(ledger.calls>=limit('MAX_MODEL_CALLS',100)||ledger.tokens>=limit('MAX_MODEL_TOKENS',200000)||ledger.spent>=limit('DAILY_BUDGET_USD',2))return job;
 // Web budget rejection occurs before HTTP: no unknown ticket may be discarded.
 const step=job.activeStep,output={day,step,calls:ledger.calls,tokens:ledger.tokens,spent:ledger.spent,tokenLimit:limit('MAX_MODEL_TOKENS',200000)};
 job.checkpoints['budget-resume:'+hash(output)]={status:'success',inputHash:hash({id,step}),output,outputHash:hash(output)};
 job.activeStep=null;job.status='pending';job.error=null;job.events.push({at:new Date().toISOString(),message:'管理員已調整預算設定，保留全部用量與成功稿件，只續作未完成步驟'});await saveJob(store,job);return job;
}
export async function retryTransientWebJob(store:DocumentStore,id:string){
 const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
 if(job.status!=='needs_attention'||!transientModelError(job.error)||!job.activeStep||job.lease&&job.lease.expiresAt>Date.now())return job;
 const step=job.activeStep,counts=job.modelRecoveryCounts??{},attempt=job.modelRecoveryPending?.attempt??(counts[step]??0)+1;
 if(attempt>(job.storyStock?1:2)||Object.values(counts).reduce((n,v)=>n+v,0)>=(job.storyStock?2:6))return job;
 const day=job.modelRecoveryPending?.day??job.activeUsageDay??taipeiDate(new Date(job.updatedAt)),key=WEB_PREFIX+'usage:'+(job.campaignId?'backfill:'+job.campaignId:day);
 const ledger=await store.get<Usage>(key),pending=ledger?.reservations.filter(r=>r.jobId===id&&['reserved','unknown'].includes(r.status)&&!r.acknowledgedAt)??[];
 const ticket=job.modelRecoveryPending?.ticket??pending[0]?.id,r=ledger?.reservations.find(v=>v.id===ticket);
 if(!r||r.status!=='unknown'||pending.some(v=>v.id!==ticket)||r.acknowledgedAt&&!job.modelRecoveryPending)return job;
 // Persist intent first so a storage interruption cannot acknowledge a later request.
 job.modelRecoveryPending={step,ticket,day,attempt};job.lease={owner:'model-recovery:'+randomUUID(),expiresAt:Date.now()+30000};await saveJob(store,job);
 const at=new Date().toISOString(),notes='Bounded automatic continuation after a transient provider failure. Retain unknown status, full reserved tokens, calls and conservative charges; retry only the interrupted checkpoint.';
 await changeDocument<Usage>(store,key,()=>{throw Error('MISSING_BUDGET');},v=>{
  const old=v.reservations.find(v=>v.id===ticket);if(!old||old.status!=='unknown')throw Error('USAGE_REVIEW_CHANGED');
  if(old.acknowledgedAt&&old.acknowledgement?.actor!=='workflow_bounded_retry')throw Error('USAGE_REVIEW_CHANGED');
  old.acknowledgedAt??=at;old.acknowledgement={actor:'workflow_bounded_retry',notes};
 });
 const output={step,ticket,day,attempt,at,retainedUnknown:true,budgetUnchanged:true};
 job.checkpoints['automatic-recovery:'+step+':'+attempt]={status:'success',inputHash:hash({id,step,ticket}),output,outputHash:hash(output)};
 job.modelRecoveryCounts={...counts,[step]:attempt};delete job.modelRecoveryPending;job.activeStep=null;job.lease=null;job.status='pending';job.error=null;job.waitUntil=Date.now()+30000;
 job.events.push({at,message:'供應商暫時逾時／故障，保留未知用量與成功稿件，30秒後只續作中斷步驟（'+attempt+'/2）'});await saveJob(store,job);return job;
}
export async function acknowledgeBackfillUsage(store:DocumentStore,id:string,notes:string,actor:string){
 if(notes.trim().length<40)throw Error('USAGE_REVIEW_NOTES_REQUIRED');
 const job=await store.get<WebJob>(jobKey(id));if(!job?.campaignId||job.input.kind!=='news'||job.status!=='needs_attention'||job.error!=='USAGE_RECONCILIATION_REQUIRED'||!job.activeStep||job.lease&&job.lease.expiresAt>Date.now())throw Error('USAGE_REVIEW_NOT_READY');
 const campaign=await store.get<BackfillCampaign>(campaignKey(job.campaignId));if(!campaign||campaign.status!=='needs_attention'||campaign.jobs[job.issueDate]!==id)throw Error('USAGE_REVIEW_NOT_READY');
 const key=WEB_PREFIX+'usage:backfill:'+job.campaignId,ledger=await store.get<Usage>(key),pending=ledger?.reservations.filter(r=>r.jobId===id&&['reserved','unknown'].includes(r.status)&&!r.acknowledgedAt)??[];
 if(!pending.length||pending.some(r=>r.status!=='unknown'||Date.parse(r.at)>Date.now()-300000))throw Error('USAGE_REVIEW_NOT_READY');
 const at=new Date().toISOString(),tickets=pending.map(r=>r.id);
 await changeDocument<Usage>(store,key,()=>{throw Error('MISSING_BUDGET');},v=>{for(const ticket of tickets){const r=v.reservations.find(r=>r.id===ticket);if(!r||r.status!=='unknown')throw Error('USAGE_REVIEW_CHANGED');r.acknowledgedAt=at;r.acknowledgement={notes,actor};}});
 // Unknown status, calls, reserved tokens and the conservative cost charge all
 // remain intact. Only an explicit owner-authorized continuation is recorded.
 const output={at,notes,actor,tickets,interruptedStep:job.activeStep};job.checkpoints['usage-review:'+hash(output)]={status:'success',inputHash:hash({jobId:id,interruptedStep:job.activeStep}),output,outputHash:hash(output)};
 job.activeStep=null;job.status='pending';job.error=null;job.sourceRecoveryVersion=2;job.events.push({at,message:'管理權限已記錄續作理由，未知用量與原預留全數保留；只補作未完成步驟，沿用原試刊總上限'});await saveJob(store,job);
 return {id,status:job.status,acknowledged:tickets.length,retainedUnknown:true,budgetUnchanged:true};
}
