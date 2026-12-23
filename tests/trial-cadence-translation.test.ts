import test from 'node:test';
import assert from 'node:assert/strict';
import {isPublicationDate,nextPublicationDate,nextPublicationAfter} from '../config/publication-cadence.mjs';
import {scheduledPlan,researchScheduledNews,prepareScheduledJob} from '../lib/editorial/news-schedule';
import {publicationStatus} from '../lib/editorial/publication-status';
import {evaluatePublicationMonitor} from '../lib/editorial/publication-monitor';
import {inspectPublication} from '../lib/editorial/publication-watchdog';
import {translateArticle,translationKey} from '../lib/reader/translation';
import {demoIssue} from '../fixtures/issue';
import type {DocumentStore} from '../lib/editorial/web-store';
import type {TextModelProvider} from '../lib/providers/text';
class Memory implements DocumentStore{
 rows=new Map<string,{version:number}>();
 async get<T>(key:string){return structuredClone(this.rows.get(key)??null) as T|null;}
 async create<T extends {version:number}>(key:string,value:T){if(this.rows.has(key))return false;this.rows.set(key,structuredClone(value));return true;}
 async compare<T extends {version:number}>(key:string,version:number,value:T){if(this.rows.get(key)?.version!==version)return false;this.rows.set(key,structuredClone(value));return true;}
 async list<T>(prefix:string){return [...this.rows].filter(([key])=>key.startsWith(prefix)).map(([,v])=>structuredClone(v) as T);}
}
test('three-day trial window is preserved and daily cadence resumes from 2026-12-23 across year boundary',()=>{
 for(const date of ['2026-12-08','2026-12-11','2026-12-14','2026-12-17','2026-12-20','2026-12-23','2026-12-24','2026-12-31','2027-01-01','2027-01-02'])assert.equal(isPublicationDate(date),true,date);
 for(const date of ['2026-12-09','2026-12-10','2026-12-12','2026-12-22'])assert.equal(isPublicationDate(date),false,date);
 assert.equal(isPublicationDate('2026-12-07'),true);assert.equal(nextPublicationDate('2026-12-09'),'2026-12-11');assert.equal(nextPublicationAfter('2026-12-11'),'2026-12-14');assert.equal(nextPublicationAfter('2026-12-23'),'2026-12-24');assert.throws(()=>nextPublicationDate('2026-02-30'));
});
test('one publication is prepared a day ahead; off-days do not select, generate or trigger false deadline alerts',async()=>{
 const store=new Memory(),plan=await scheduledPlan(store,'2026-12-11');
 assert.equal(plan.enabled,true);assert.equal(plan.researchAt,'2026-12-09T22:30:00.000Z');assert.equal(plan.prepareAt,'2026-12-10T01:00:00.000Z');assert.equal(plan.publishAt,'2026-12-11T04:00:00.000Z');
 assert.equal((await scheduledPlan(store,'2026-12-09')).enabled,false);let called=false;
 await researchScheduledNews(store,'2026-12-09');assert.deepEqual(await prepareScheduledJob(store,'2026-12-09',{refresh:async()=>{called=true;throw Error('must not generate');}}),{skip:true});assert.equal(called,false);
 const state=await publicationStatus(store,'2026-12-09',Date.parse('2026-12-09T10:00:00Z'));assert.equal(state.status,'not_scheduled');assert.equal(state.nextIssueDate,'2026-12-11');assert.equal(evaluatePublicationMonitor(state).healthy,true);
 const health=await inspectPublication(store,'2026-12-10',{now:Date.parse('2026-12-10T10:00:00Z'),runStatus:async()=>{throw Error('must not inspect run');},start:async()=>{throw Error('must not start generation');}});assert.equal(health.status,'not_due');
});
test('translation is generated once per exact text and concurrent opens share the persisted claim',async()=>{
 const store=new Memory(),article=demoIssue('elementary').articles[0];let calls=0,finish!:()=>void;
 const hold=new Promise<void>(resolve=>{finish=resolve;});
 const provider:TextModelProvider={async generateStructured(req){calls++;await hold;return {data:req.schema.parse({headline:'中文標題',paragraphs:article.bodyParagraphs.map(()=> '忠於原文的繁體中文翻譯。')}),usage:{input_tokens:50,output_tokens:30}};}};
 const first=translateArticle(store,article,{provider});await new Promise(resolve=>setTimeout(resolve,0));
 assert.deepEqual(await translateArticle(store,article,{provider}),{status:'pending'});finish();const result=await first;
 assert.equal(result.status,'ready');assert.deepEqual(await translateArticle(store,article,{provider}),result);assert.equal(calls,1);
 assert.notEqual(translationKey({...article,bodyParagraphs:['Changed source text']}),translationKey(article));
});
test('translation failures do not loop or discard a pending unknown request',async()=>{
 const store=new Memory(),article=demoIssue('elementary').articles[0],now=Date.parse('2026-12-09T04:00:00Z');let calls=0;
 const provider:TextModelProvider={async generateStructured(){calls++;throw Error('MODEL_TIMEOUT_OR_NETWORK');}};
 await assert.rejects(()=>translateArticle(store,article,{provider,now}),/TRANSLATION_UNAVAILABLE/);
 await assert.rejects(()=>translateArticle(store,article,{provider,now:now+1000}),/TRANSLATION_UNAVAILABLE/);assert.equal(calls,1);
 const pending=new Memory();await pending.create(translationKey(article),{version:1,status:'pending',owner:'previous-browser',startedAt:now-130000,attempts:1});
 await assert.rejects(()=>translateArticle(pending,article,{provider,now}),/TRANSLATION_UNAVAILABLE/);assert.equal(calls,1);
});
