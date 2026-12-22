import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {createTextProvider,textModel,textConfigured} from '../lib/providers/routed-text';
import {webBudget} from '../lib/editorial/web-budget';
import {probeTextProvider} from '../lib/editorial/text-probe';
import {prepareStockStory} from '../lib/editorial/story-stock';
import {defaultNewsSettings,newsRoundKey,type NewsRound} from '../lib/editorial/news-config';
import {jobKey} from '../lib/editorial/web-jobs';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import type {WebJob} from '../lib/editorial/web-types';
class Memory implements DocumentStore{
 rows=new Map<string,unknown>();async get<T>(key:string){return structuredClone(this.rows.get(key)??null) as T|null;}
 async create<T extends {version:number}>(key:string,value:T){if(this.rows.has(key))return false;this.rows.set(key,structuredClone(value));return true;}
 async compare<T extends {version:number}>(key:string,version:number,value:T){if((this.rows.get(key) as T)?.version!==version)return false;this.rows.set(key,structuredClone(value));return true;}
 async list<T>(prefix:string){return [...this.rows].filter(([key])=>key.startsWith(prefix)).map(([,value])=>structuredClone(value) as T);}
}
function env(t:{after:(fn:()=>void)=>void},extra:Record<string,string|undefined>={}){
 const values:Record<string,string|undefined>={WEB_TEXT_PROVIDER:'google',LLM_PROVIDER:'nvidia',GEMINI_MODEL:'gemini-3.6-flash',GEMINI_FALLBACK_MODEL:undefined,GEMINI_API_KEY:'synthetic-google',GOOGLE_API_KEY:undefined,LLM_API_KEY:'synthetic-nvidia',WRITER_MODEL:'nvidia/nemotron-3-ultra-550b-a55b',REVIEWER_MODEL:undefined,SELECTOR_MODEL:undefined,GEMINI_INPUT_USD_PER_MILLION:undefined,GEMINI_OUTPUT_USD_PER_MILLION:undefined,LLM_INPUT_USD_PER_MILLION:'0',LLM_OUTPUT_USD_PER_MILLION:'0',DAILY_BUDGET_USD:'2',MAX_MODEL_TOKENS:'200000',MAX_MODEL_CALLS:'100',...extra};
 const before=Object.fromEntries(Object.keys(values).map(key=>[key,process.env[key]]));
 for(const [key,value]of Object.entries(values)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 t.after(()=>{for(const [key,value]of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}});
}
const request={task:'facts' as const,system:'Return ok.',data:{},schema:z.object({ok:z.literal(true)}).strict(),model:'gemini-3.6-flash',timeoutMs:1000,maxOutputTokens:64};
const reply=()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"ok":true}'}}],usage:{prompt_tokens:40,completion_tokens:30}});

test('Gemini is used with only its own key; legacy NVIDIA model names do not leak into Google requests',async t=>{
 env(t,{LLM_API_KEY:undefined});const store=new Memory(),calls:string[]=[];
 assert.equal(textConfigured(),true);assert.equal(textModel('select'),'gemini-3.6-flash');assert.equal(textModel('write'),'gemini-3.6-flash');
 t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{calls.push(url);const body=JSON.parse(init.body as string);assert.equal(body.model,'gemini-3.6-flash');assert.equal(body.reasoning_effort,'low');assert.equal(body.response_format.type,'json_schema');return reply();});
 const provider=createTextProvider(name=>webBudget(store,'only-google',async()=>{},'2026-12-22',undefined,name));
 assert.deepEqual((await provider.generateStructured({...request,model:'nvidia/old-model'})).data,{ok:true});assert.deepEqual(calls,['https://generativelanguage.googleapis.com/v1beta/openai/chat/completions']);
});

test('an explicit primary rejection makes at most one NVIDIA fallback and retains both reservations',async t=>{
 env(t);const store=new Memory(),calls:string[]=[];
 t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{calls.push(url);if(url.includes('googleapis'))return Response.json({error:'denied'}, {status:403});assert.equal(JSON.parse(init.body as string).model,'nvidia/nemotron-3-ultra-550b-a55b');return reply();});
 const provider=createTextProvider(name=>webBudget(store,'fallback',async()=>{},'2026-12-22',undefined,name));
 assert.deepEqual((await provider.generateStructured(request)).data,{ok:true});assert.equal(calls.length,2);
 const ledger=await store.get<{calls:number;spent:number;reservations:{status:string}[]}>(WEB_PREFIX+'usage:2026-12-22');
 assert.equal(ledger!.calls,2);assert.ok(ledger!.spent>0);assert.deepEqual(ledger!.reservations.map(r=>r.status),['declined','settled']);
});

test('a failed backup preserves the primary error; unknown usage never starts a second provider',async t=>{
 env(t);let calls=0;const store=new Memory();
 t.mock.method(globalThis,'fetch',async()=>{calls++;return Response.json({error:'denied'},{status:calls===1?403:401});});
 await assert.rejects(()=>createTextProvider(name=>webBudget(store,'both-rejected',async()=>{},'2026-12-22',undefined,name)).generateStructured(request),/MODEL_HTTP_403/);assert.equal(calls,2);
 t.mock.restoreAll();calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;throw Error('synthetic network loss');});
 const unknown=createTextProvider(name=>webBudget(store,'unknown',async()=>{},'2026-12-22',undefined,name));
 await assert.rejects(()=>unknown.generateStructured(request),/MODEL_TIMEOUT_OR_NETWORK/);assert.equal(calls,1);
 await assert.rejects(()=>unknown.generateStructured(request),/USAGE_RECONCILIATION_REQUIRED/);assert.equal(calls,1);
});

test('the USD limit applies to Gemini even when no price variables were configured',async t=>{
 env(t,{DAILY_BUDGET_USD:'0.001'});let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return reply();});
 const store=new Memory();await assert.rejects(()=>createTextProvider(name=>webBudget(store,'cap',async()=>{},'2026-12-22',undefined,name)).generateStructured(request),/BUDGET_EXCEEDED/);assert.equal(calls,0);
});

test('production-key probes are tiny, persistent and idempotent, with a daily receipt cap',async t=>{
 env(t);let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return reply();});const store=new Memory(),id=randomUUID();
 const result=await probeTextProvider(store,id);assert.equal(result.status,'ready');assert.equal(result.route?.provider,'google');assert.equal(result.route?.fallback,false);
 assert.deepEqual(await probeTextProvider(store,id),result);assert.equal(calls,1);
 await probeTextProvider(store,randomUUID());await probeTextProvider(store,randomUUID());
 const capped=await probeTextProvider(store,randomUUID());assert.equal(capped.error,'PROBE_DAILY_LIMIT');assert.equal(calls,3);
});

test('a provider migration can replace one failed daily research attempt without bypassing concurrent stock claims',async t=>{
 env(t,{LLM_API_KEY:undefined});const store=new Memory(),date='2026-12-22',now=Date.parse(date+'T02:00:00Z');
 store.rows.set(WEB_PREFIX+'story-stock-control',{version:1,lastStartedAt:now-60000,roundAttemptDate:date});
 let refreshes=0;
 const refresh=async()=>{refreshes++;const id=randomUUID();const round:NewsRound={version:1,id,issueDate:date,createdAt:new Date(now).toISOString(),settings:structuredClone(defaultNewsSettings),status:'ready',candidates:Array.from({length:4},(_,i)=>({id:'synthetic-'+i,sourceId:'bbc-world',publisher:'BBC',title:'Verified story '+i,url:'https://www.bbc.com/news/'+i,publishedAt:new Date(now).toISOString(),excerpt:'Verified evidence',category:'world' as const})),recommendedIds:['synthetic-0','synthetic-1','synthetic-2','synthetic-3'],failures:[],usage:{calls:0,inputTokens:0,outputTokens:0}};await store.create(newsRoundKey(id),round);return round;};
 const result=await Promise.allSettled([prepareStockStory(store,date,now,{refresh}),prepareStockStory(store,date,now,{refresh})]);
 assert.equal(result.filter(r=>r.status==='fulfilled'&&'id'in r.value).length,1);assert.equal(refreshes,1);
 const done=result.find(r=>r.status==='fulfilled'&&'id'in r.value);assert.ok(done?.status==='fulfilled'&&'id'in done.value);
 const job=await store.get<WebJob>(jobKey(done.value.id!));assert.equal(job!.textProvider,'google');assert.equal(job!.model,'gemini-3.6-flash');
 assert.deepEqual(await prepareStockStory(store,date,now,{refresh}),{skip:'story_in_progress'});assert.equal(refreshes,1);
});

test('Flash-Lite uses its lower model-specific pricing and HTTP 402 is recorded as declined rather than unknown',async t=>{
 env(t,{GEMINI_MODEL:'gemini-3.5-flash-lite',LLM_API_KEY:undefined});
 assert.equal(textModel('select'),'gemini-3.5-flash-lite');assert.equal(textModel('write'),'gemini-3.5-flash-lite');
 const store=new Memory();
 t.mock.method(globalThis,'fetch',async()=>Response.json({choices:[{finish_reason:'stop',message:{content:'{"ok":true}'}}],usage:{prompt_tokens:100000,completion_tokens:10000}}));
 const provider=createTextProvider((name,model)=>webBudget(store,'flash-lite',async()=>{},'2026-12-22',undefined,name,model));
 await provider.generateStructured({...request,model:'gemini-3.5-flash-lite'});
 const ledger=await store.get<{spent:number;reservations:{status:string}[]}>(WEB_PREFIX+'usage:2026-12-22');
 // 0.1M * $0.30 + 0.01M * $2.50 = $0.055 (vs $0.225 under 3.6 Flash 2027 rates)
 assert.ok(Math.abs(ledger!.spent-0.055)<0.0001,`expected ~$0.055, got ${ledger!.spent}`);

 t.mock.restoreAll();
 t.mock.method(globalThis,'fetch',async()=>Response.json({error:'payment_required'},{status:402}));
 const depleted=createTextProvider((name,model)=>webBudget(store,'depleted',async()=>{},'2026-12-23',undefined,name,model));
 await assert.rejects(()=>depleted.generateStructured({...request,model:'gemini-3.5-flash-lite'}),/MODEL_HTTP_402/);
 const nextLedger=await store.get<{calls:number;reservations:{status:string;httpStatus?:number}[]}>(WEB_PREFIX+'usage:2026-12-23');
 assert.equal(nextLedger!.calls,1);assert.equal(nextLedger!.reservations[0].status,'declined');assert.equal(nextLedger!.reservations[0].httpStatus,402);
 // Declined 402 must not lock the job with USAGE_RECONCILIATION_REQUIRED once credits are restored.
 t.mock.restoreAll();t.mock.method(globalThis,'fetch',async()=>reply());
 assert.deepEqual((await depleted.generateStructured({...request,model:'gemini-3.5-flash-lite'})).data,{ok:true});
});
