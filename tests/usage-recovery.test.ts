import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {acknowledgeBackfillUsage,retryTransientWebJob,resumeBudgetBlockedWebJob} from '../lib/editorial/usage-recovery';
import {webBudget} from '../lib/editorial/web-budget';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import {campaignKey,type BackfillCampaign} from '../lib/editorial/backfill';
import {importReviewPacket,jobKey} from '../lib/editorial/web-jobs';
import {publicationCatalog} from '../lib/publications/catalog';

async function interrupted(){
 const rows=new Map<string,unknown>(),store:DocumentStore={async get<T>(k:string){return structuredClone(rows.get(k)??null) as T|null;},async create(k,v){if(rows.has(k))return false;rows.set(k,structuredClone(v));return true;},async compare(k,n,v){if((rows.get(k) as {version:number})?.version!==n)return false;rows.set(k,structuredClone(v));return true;},async list<T>(p:string){return [...rows].filter(([k])=>k.startsWith(p)).map(([,v])=>structuredClone(v) as T);}};
 const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!,job=await importReviewPacket(store,randomUUID(),packet.id,packet.fingerprint);
 job.status='needs_attention';job.error='MODEL_TIMEOUT_OR_NETWORK';job.activeStep='timed-out-step';job.activeUsageDay='2026-12-07';rows.set(jobKey(job.id),structuredClone(job));
 const key=WEB_PREFIX+'usage:2026-12-07',ledger={version:1,calls:8,tokens:44000,spent:.4,reservations:[{id:'failed-ticket',jobId:job.id,status:'unknown',tokens:5000,cost:.1,at:new Date().toISOString()}]};rows.set(key,structuredClone(ledger));return{rows,store,job,key,ledger};
}

test('transient recovery retains every unknown charge and successful checkpoint, then retries only the interrupted step',async()=>{
 const {store,job,key,ledger}=await interrupted(),before=structuredClone(job),out=await retryTransientWebJob(store,job.id);
 assert.equal(out.status,'pending');assert.equal(out.activeStep,null);assert.equal(out.modelRecoveryCounts?.['timed-out-step'],1);assert.ok(out.waitUntil!>Date.now());
 assert.deepEqual(out.editions,before.editions);assert.deepEqual(out.pdfs,before.pdfs);assert.deepEqual(out.usage,before.usage);
 const after=(await store.get<typeof ledger>(key))!;assert.equal(after.calls,ledger.calls);assert.equal(after.tokens,ledger.tokens);assert.equal(after.spent,ledger.spent);assert.equal(after.reservations[0].status,'unknown');
 const budget=webBudget(store,job.id,async()=>{},'2026-12-07');const next=await budget.reserve(10,10);await budget.fail(next);await assert.rejects(async()=>await budget.reserve(10,10),/USAGE_RECONCILIATION_REQUIRED/);
});

test('transient recovery refuses business, credential, budget and factual failures, live leases and multiple unknown requests',async()=>{
 for(const error of ['MODEL_HTTP_401','BUDGET_EXCEEDED','MODEL_SCHEMA_INVALID','NEEDS_REVIEW:story:junior','USAGE_RECONCILIATION_REQUIRED']){
  const {rows,store,job}=await interrupted();job.error=error;rows.set(jobKey(job.id),job);assert.equal((await retryTransientWebJob(store,job.id)).status,'needs_attention');
 }
 const {rows,store,job,key,ledger}=await interrupted();job.lease={owner:'busy',expiresAt:Date.now()+30000};rows.set(jobKey(job.id),job);assert.equal((await retryTransientWebJob(store,job.id)).status,'needs_attention');
 job.lease=null;rows.set(jobKey(job.id),job);ledger.reservations.push({...ledger.reservations[0],id:'another-unknown'});rows.set(key,ledger);assert.equal((await retryTransientWebJob(store,job.id)).status,'needs_attention');
});

test('transient recovery caps attempts and safely resumes an acknowledged intent after a storage interruption',async()=>{
 const {rows,store,job,key,ledger}=await interrupted();job.modelRecoveryPending={step:job.activeStep!,ticket:'failed-ticket',day:'2026-12-07',attempt:1};
 (ledger.reservations[0] as typeof ledger.reservations[0]&{acknowledgedAt:string;acknowledgement:unknown}).acknowledgedAt=new Date().toISOString();
 Object.assign(ledger.reservations[0],{acknowledgement:{actor:'workflow_bounded_retry',notes:'retained'}});rows.set(key,ledger);rows.set(jobKey(job.id),job);
 const resumed=await retryTransientWebJob(store,job.id);assert.equal(resumed.modelRecoveryCounts?.['timed-out-step'],1);assert.equal(resumed.modelRecoveryPending,undefined);
 resumed.status='needs_attention';resumed.error='MODEL_TIMEOUT_OR_NETWORK';resumed.activeStep='timed-out-step';resumed.modelRecoveryCounts!['timed-out-step']=2;rows.set(jobKey(job.id),resumed);
 assert.equal((await retryTransientWebJob(store,job.id)).status,'needs_attention');
});

test('budget resume retains ledger totals, refuses unresolved requests and never silently increases limits',async()=>{
 const {rows,store,job,key,ledger}=await interrupted();job.error='BUDGET_EXCEEDED';rows.set(jobKey(job.id),job);
 assert.equal((await resumeBudgetBlockedWebJob(store,job.id)).status,'needs_attention');
 ledger.reservations[0].status='settled';ledger.tokens=999999;rows.set(key,ledger);assert.equal((await resumeBudgetBlockedWebJob(store,job.id)).status,'needs_attention');
 ledger.tokens=44000;rows.set(key,ledger);const resumed=await resumeBudgetBlockedWebJob(store,job.id);assert.equal(resumed.status,'pending');assert.equal(resumed.activeStep,null);
 assert.deepEqual(await store.get(key),ledger);assert.deepEqual(resumed.editions,job.editions);assert.deepEqual(resumed.pdfs,job.pdfs);
});
test('explicit continuation retains unknown charges, tokens and calls, and never acknowledges a later unknown request',async()=>{
 const rows=new Map<string,unknown>(),store:DocumentStore={async get<T>(key:string){return structuredClone(rows.get(key) as T??null);},async create(key,value){if(rows.has(key))return false;rows.set(key,structuredClone(value));return true;},async compare(key,version,value){if((rows.get(key) as {version:number})?.version!==version)return false;rows.set(key,structuredClone(value));return true;},async list<T>(prefix:string){return [...rows].filter(([key])=>key.startsWith(prefix)).map(([,v])=>structuredClone(v) as T);}};
 const base=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!,id=randomUUID(),campaign=randomUUID(),job=await importReviewPacket(store,id,base.id,base.fingerprint),ledgerKey=WEB_PREFIX+'usage:backfill:'+campaign;
 job.input={kind:'news',issueDate:job.issueDate,roundId:randomUUID(),sourceIds:job.facts.map(f=>f.story_id),direction:'',imageGeneration:true,autoSelect:true,campaignId:campaign};job.facts=job.facts.slice(0,3);job.campaignId=campaign;job.status='needs_attention';job.error='USAGE_RECONCILIATION_REQUIRED';job.activeStep='interrupted';job.editions=[];rows.set(jobKey(id),structuredClone(job));
 rows.set(campaignKey(campaign),{version:1,id:campaign,status:'needs_attention',dates:[job.issueDate],jobs:{[job.issueDate]:id},limits:{calls:30,tokens:100000,usd:2,images:12}});
 const original={version:1,calls:11,tokens:34567,spent:.5,reservations:[{id:'unknown-ticket',jobId:id,status:'unknown',tokens:5000,input:0,output:0,cost:.1,known:true,at:new Date(Date.now()-600000).toISOString()}]};rows.set(ledgerKey,structuredClone(original));
 const notes='Continue the explicitly authorized historical test while retaining the entire previous unknown reservation and its conservative cost charge.';
 const result=await acknowledgeBackfillUsage(store,id,notes,'owner_setup');assert.equal(result.acknowledged,1);assert.equal(result.budgetUnchanged,true);
 const after=await store.get<typeof original>(ledgerKey);assert.equal(after?.calls,11);assert.equal(after?.tokens,34567);assert.equal(after?.spent,.5);assert.equal(after?.reservations[0].status,'unknown');assert.equal(after?.reservations[0].tokens,5000);assert.equal(after?.reservations[0].cost,.1);
 const c=(await store.get<BackfillCampaign>(campaignKey(campaign)))!;c.status='running';rows.set(campaignKey(campaign),c);
 const budget=webBudget(store,id,async()=>{},undefined,{id:campaign,issueDate:job.issueDate}),ticket=await budget.reserve(10,10);await budget.fail(ticket);await assert.rejects(async()=>await budget.reserve(10,10),/USAGE_RECONCILIATION_REQUIRED/);
 await assert.rejects(()=>acknowledgeBackfillUsage(store,id,notes,'owner_setup'),/USAGE_REVIEW_NOT_READY/);
});
