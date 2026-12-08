import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectPublication,publicationHealthKey,type PublicationHealth} from '../lib/editorial/publication-watchdog';
import {emptyNewsPlan,newsPlanKey} from '../lib/editorial/news-config';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import {publicationCatalog} from '../lib/publications/catalog';
import {importReviewPacket,jobKey,saveJob,canPublishWebJob} from '../lib/editorial/web-jobs';
const date='2026-12-07',now=Date.parse(date+'T10:00:00+08:00');
class Memory implements DocumentStore{
 rows=new Map<string,unknown>();async get<T>(k:string){return structuredClone(this.rows.get(k)??null) as T|null;}async create(k:string,v:unknown){if(this.rows.has(k))return false;this.rows.set(k,structuredClone(v));return true;}async compare(k:string,n:number,v:unknown){if((this.rows.get(k) as {version:number})?.version!==n)return false;this.rows.set(k,structuredClone(v));return true;}async list<T>(p:string){return [...this.rows].filter(([k])=>k.startsWith(p)).map(([,v])=>structuredClone(v) as T);}
}
test('a finished paper stranded by the old quiz gate gets exactly one recovery after the restart cap',async()=>{
 const store=new Memory(),packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
 const job=await importReviewPacket(store,'00000000-0000-4000-8000-000000000008',packet.id,packet.fingerprint);
 job.issueDate=date;job.status='needs_review';job.learningVersion='quiz-v1';job.quizzes={};
 job.pdfs=job.editions.flatMap(e=>(['color','ink'] as const).map(mode=>({edition:e.edition,mode,path:`web-editorial/${job.id}/${e.edition}-${mode}.pdf`,sha256:'a'.repeat(64),pages:2})));
 await saveJob(store,job);assert.equal(canPublishWebJob(job),true);
 store.rows.set(newsPlanKey(date),{...emptyNewsPlan(date),jobId:job.id,runId:'failed',error:'QUIZ_REVIEW_REQUIRED'});
 store.rows.set(publicationHealthKey(date),{version:1,date,checkedAt:new Date(now-3600000).toISOString(),status:'blocked',attempts:2});
 let starts=0;const services={now,runStatus:async()=> 'failed',start:async()=>{starts++;return 'new';}};
 assert.equal((await inspectPublication(store,date,services)).status,'recovering');assert.equal(starts,1);
 assert.equal((await inspectPublication(store,date,{...services,now:now+15*60000})).reason,'WATCHDOG_RETRY_LIMIT');assert.equal(starts,1);
 const current=await store.get<typeof job>(jobKey(job.id));assert.deepEqual(current?.usage,job.usage);assert.deepEqual(current?.quizzes,{});
});
test('watchdog never restarts a live workflow, a published issue, or an issue before selection time',async()=>{
 const store=new Memory(),plan={...emptyNewsPlan(date),runId:'live'};store.rows.set(newsPlanKey(date),plan);let starts=0;
 const services={now,runStatus:async()=> 'running',start:async()=>{starts++;return 'new';}};
 assert.equal((await inspectPublication(store,date,services)).status,'running');
 assert.equal((await inspectPublication(store,date,{...services,now:Date.parse(date+'T08:00:00+08:00')})).status,'not_due');
 store.rows.set(WEB_PREFIX+'release:'+date,{version:1});assert.equal((await inspectPublication(store,date,services)).status,'published');assert.equal(starts,0);
});
test('watchdog recovers a failed hook once, preserves selection and limits subsequent automatic recoveries',async()=>{
 const store=new Memory(),plan={...emptyNewsPlan(date),runId:'failed',selectedIds:['a','b','c','d']};store.rows.set(newsPlanKey(date),plan);let starts=0;
 const services={now,runStatus:async()=> 'failed',start:async()=>{starts++;return 'recovered';}};
 assert.equal((await inspectPublication(store,date,services)).status,'recovering');assert.equal(starts,1);
 assert.deepEqual((await store.get<typeof plan>(newsPlanKey(date)))!.selectedIds,plan.selectedIds);
 await assert.rejects(()=>inspectPublication(store,date,services),/WATCHDOG_ALREADY_RECOVERING/);assert.equal(starts,1);
 await inspectPublication(store,date,{...services,now:now+15*60000});assert.equal(starts,2);
 const result=await inspectPublication(store,date,{...services,now:now+30*60000});assert.equal(result.reason,'WATCHDOG_RETRY_LIMIT');assert.equal(starts,2);
});
test('watchdog reports overdue and unknown states without creating parallel runs or bypassing review',async()=>{
 const id='00000000-0000-4000-8000-000000000007',store=new Memory(),plan={...emptyNewsPlan(date),runId:'failed',jobId:id};store.rows.set(newsPlanKey(date),plan);
 store.rows.set(WEB_PREFIX+'job:'+id,{status:'needs_attention',error:'BUDGET_EXCEEDED',lease:null,activeStep:'blocked'});let starts=0;
 const services={now,runStatus:async()=> 'failed',start:async()=>{starts++;return 'new';}};
 assert.equal((await inspectPublication(store,date,services)).reason,'BUDGET_EXCEEDED');assert.equal(starts,0);
 assert.equal((await inspectPublication(store,date,{...services,runStatus:async()=>{throw Error('unavailable');}})).reason,'WORKFLOW_STATUS_UNAVAILABLE');
 store.rows.set(WEB_PREFIX+'job:'+id,{status:'running',updatedAt:new Date(now-30*60000).toISOString()});
 assert.equal((await inspectPublication(store,date,{...services,runStatus:async()=> 'running'})).reason,'GENERATION_PROGRESS_STALE');assert.equal(starts,0);
 const late=await inspectPublication(store,date,{...services,now:Date.parse(date+'T12:15:00+08:00'),runStatus:async()=> 'running'});
 assert.equal(late.status,'missed_deadline');assert.equal(starts,0);
 assert.equal((await store.get<PublicationHealth>(publicationHealthKey(date)))?.reason,'PUBLICATION_OVERDUE');
});
