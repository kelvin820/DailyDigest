import test from 'node:test';
import assert from 'node:assert/strict';
import {previousPublicationDate,previousPublicationBefore} from '../config/publication-cadence.mjs';
import {monitorPublication} from '../lib/editorial/publication-monitor';
import {publicationStatus,publicationErrorCode} from '../lib/editorial/publication-status';
import {inspectPublicationWindow} from '../lib/editorial/publication-watchdog';
import {advanceEditionStep,prepareStockStep} from '../workflows/steps';
import {newsPlanKey} from '../lib/editorial/news-config';
import {jobKey,releaseKey} from '../lib/editorial/web-jobs';
import {publishScheduledJob} from '../lib/editorial/news-schedule';
import {publicationCatalog} from '../lib/publications/catalog';
import type {DocumentStore} from '../lib/editorial/web-store';

class Memory implements DocumentStore{
 rows=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.rows.get(key)??null) as T|null;}
 async create<T extends {version:number}>(key:string,value:T){if(this.rows.has(key))return false;this.rows.set(key,structuredClone(value));return true;}
 async compare<T extends {version:number}>(key:string,version:number,value:T){if((this.rows.get(key) as T)?.version!==version)return false;this.rows.set(key,structuredClone(value));return true;}
 async list<T>(prefix:string){return [...this.rows].filter(([key])=>key.startsWith(prefix)).map(([,v])=>structuredClone(v) as T);}
}
const now=Date.parse('2026-12-22T06:00:00Z');
function published(store:Memory,date:string){
 const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
 store.rows.set(releaseKey(date),{version:1,issueDate:date,releasedAt:date+'T03:59:00Z',pdfs:[],editions:packet.editions.map(e=>({...e,issueDate:date,articles:e.articles.map(a=>({...a,image:{...a.image,kind:'generated_illustration'}}))}))});
}

test('previous issue dates cross month/year boundaries and preserve the historical trial window',()=>{
 assert.equal(previousPublicationDate('2026-12-22'),'2026-12-20');
 assert.equal(previousPublicationDate('2027-01-01'),'2027-01-01');
 assert.equal(previousPublicationBefore('2027-01-01'),'2026-12-31');
 assert.equal(previousPublicationBefore('2026-12-23'),'2026-12-20');
 assert.equal(previousPublicationBefore('2026-12-07'),'2026-12-06');
 assert.throws(()=>previousPublicationDate('2026-02-30'));
});

test('an unresolved missing issue stays unhealthy on rest days and during the next issue preparation',async()=>{
 const store=new Memory();
 store.rows.set(newsPlanKey('2026-12-20'),{version:1,jobId:null,error:'Step "prepareDailyStep" failed after 0 retries: MODEL_HTTP_403'});
 const off=await monitorPublication(store,'2026-12-22',now);
 assert.equal(off.healthy,false);assert.equal(off.date,'2026-12-20');assert.equal(off.checkedDate,'2026-12-22');assert.equal(off.reason,'publication_overdue');assert.equal(off.nextIssueDate,'2026-12-23');
 assert.equal(off.errorCode,'MODEL_HTTP_403');
 const beforePublish=await monitorPublication(store,'2026-12-23',Date.parse('2026-12-22T23:00:00Z'));
 assert.equal(beforePublish.healthy,false);assert.equal(beforePublish.date,'2026-12-20');
 published(store,'2026-12-20');
 assert.equal((await monitorPublication(store,'2026-12-22',now)).healthy,true);
 assert.equal((await monitorPublication(new Memory(),'2026-12-10',Date.parse('2026-12-10T04:00:00Z'))).healthy,true);
});

test('public diagnostics expose infrastructure codes without leaking raw provider errors or URLs',()=>{
 assert.equal(publicationErrorCode('Step "prepareDailyStep" failed: MODEL_HTTP_403'),'MODEL_HTTP_403');
 assert.equal(publicationErrorCode('PUBLICATION_NOT_SCHEDULED'),'PUBLICATION_NOT_SCHEDULED');
 assert.equal(publicationErrorCode('PRIVATE_MODEL_ERROR'),undefined);
 assert.equal(publicationErrorCode('request to https://private.example/ failed with credential data'),undefined);
});

test('a failed stock preparation is a failed workflow step, not a successful silent skip',async t=>{
 const names=['DAILY_DIGEST_SUPABASE_URL','DAILY_DIGEST_SUPABASE_SECRET_KEY'] as const,original=names.map(key=>process.env[key]);
 t.after(()=>names.forEach((key,index)=>{if(original[index]===undefined)delete process.env[key];else process.env[key]=original[index];}));
 process.env.DAILY_DIGEST_SUPABASE_URL='';process.env.DAILY_DIGEST_SUPABASE_SECRET_KEY='sb_secret_synthetic';
 await assert.rejects(()=>prepareStockStep('2026-12-22'),/DATABASE_NOT_CONFIGURED/);
});

test('a new complete issue recovers monitoring while the historical missing issue remains visible',async()=>{
 const store=new Memory();published(store,'2026-12-23');
 const result=await monitorPublication(store,'2026-12-23',Date.parse('2026-12-23T04:06:00Z'));
 assert.equal(result.healthy,true);assert.equal(result.date,'2026-12-23');assert.equal(result.counts?.articles,12);
 assert.equal((await publicationStatus(store,'2026-12-20',now)).status,'delayed');
 const missing=new Memory();published(missing,'2026-12-20');
 const next=await monitorPublication(missing,'2026-12-23',Date.parse('2026-12-23T04:06:00Z'));
 assert.equal(next.healthy,false);assert.equal(next.date,'2026-12-23');
});

test('watchdog retains a missed issue without generating historical news or blocking the upcoming issue',async()=>{
 const store=new Memory(),starts:string[]=[];
 const result=await inspectPublicationWindow(store,'2026-12-22',{now,runStatus:async()=> 'completed',start:async date=>{starts.push(date);return 'synthetic-upcoming-run';}});
 assert.deepEqual(starts,['2026-12-23']);assert.equal(result.upcoming.status,'recovering');
 assert.equal(result.previous?.date,'2026-12-20');assert.equal(result.previous?.status,'missed_deadline');assert.equal(result.previous?.reason,'RECOVERY_WINDOW_EXPIRED');
});

test('real workflow step permits off-day stock preparation but still rejects off-day publication',async t=>{
 const id='00000000-0000-4000-8000-000000000001',waitUntil=Date.now()+60000;
 let job={id,version:1,issueDate:'2026-12-22',status:'pending',input:{kind:'news',autoSelect:true},editions:[],facts:[],waitUntil,storyStock:{id,candidateId:'synthetic'}} as Record<string,unknown>;
 const keys=['DAILY_DIGEST_SUPABASE_URL','DAILY_DIGEST_SUPABASE_SECRET_KEY'] as const,original=keys.map(key=>process.env[key]);
 t.after(()=>keys.forEach((key,index)=>{if(original[index]===undefined)delete process.env[key];else process.env[key]=original[index];}));
 process.env.DAILY_DIGEST_SUPABASE_URL='https://synthetic-continuity.example.invalid';process.env.DAILY_DIGEST_SUPABASE_SECRET_KEY='sb_secret_synthetic_continuity';
 let reads=0;
 t.mock.method(globalThis,'fetch',async(input:RequestInfo|URL,init?:RequestInit)=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  assert.equal(url.origin,'https://synthetic-continuity.example.invalid');assert.equal(url.pathname,'/rest/v1/app_settings');assert.equal(init?.method??'GET','GET');reads++;
  return Response.json({value:job});
 });
 const allowed=await advanceEditionStep(id);assert.equal(allowed.status,'pending');assert.equal(allowed.error,undefined);assert.equal(allowed.waitUntil,waitUntil);assert.equal(reads,2);
 const store=new Memory();store.rows.set(jobKey(id),job);
 await assert.rejects(()=>publishScheduledJob(store,id,{pdfs:[],releasedAt:new Date().toISOString(),fingerprint:'a'.repeat(64)}),/AUTO_PUBLICATION_DISABLED/);
 job={...job};delete job.storyStock;
 const blocked=await advanceEditionStep(id);assert.equal(blocked.error,'PUBLICATION_NOT_SCHEDULED');assert.equal(reads,3);
});
