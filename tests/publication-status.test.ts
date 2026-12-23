import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationStatus} from '../lib/editorial/publication-status';
import {scheduledPlan} from '../lib/editorial/news-schedule';
import {newsPlanKey,emptyNewsPlan} from '../lib/editorial/news-config';
import {jobKey,releaseKey} from '../lib/editorial/web-jobs';
import {publicationCatalog} from '../lib/publications/catalog';
import type {DocumentStore} from '../lib/editorial/web-store';
const date='2026-12-08',id='10000000-0000-4000-a000-000000000001';
function memory(){const rows=new Map<string,unknown>();const store:DocumentStore={get:async<T>(key:string)=>structuredClone(rows.get(key)??null) as T|null,create:async()=>false,compare:async()=>false,list:async()=>[]};return {store,rows};}
test('early research runs at 03:30, keeps 06:00 selection and 08:00 publication, and public health never exposes private failure details',async()=>{
 const {store,rows}=memory(),times=await scheduledPlan(store,date);
 assert.equal(times.researchAt,'2026-12-07T19:30:00.000Z');
 assert.equal(times.prepareAt,'2026-12-07T22:00:00.000Z');assert.equal(times.publishAt,date+'T00:00:00.000Z');
 rows.set(newsPlanKey(date),{...emptyNewsPlan(date),jobId:id});rows.set(jobKey(id),{status:'needs_attention',error:'PRIVATE_MODEL_ERROR',usage:{tokens:999}});
 const status=await publicationStatus(store,date,Date.parse('2026-12-07T23:00:00Z'));assert.equal(status.status,'action_required');assert.ok(!JSON.stringify(status).includes('PRIVATE_MODEL_ERROR'));assert.ok(!JSON.stringify(status).includes(id));
 const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
 rows.set(jobKey(id),{status:'needs_review',input:{kind:'generate'},facts:packet.facts,editions:packet.editions,reviews:packet.reviews,pdfs:Array.from({length:6},()=>({})),drafts:[],activeStep:null});assert.equal((await publicationStatus(store,date,Date.parse('2026-12-07T23:00:00Z'))).status,'ready');
 assert.equal((await publicationStatus(store,date,Date.parse(date+'T00:10:00Z'))).status,'delayed');
});
test('public publication verification reports actual release time and only completeness counts',async()=>{
 const {store,rows}=memory(),packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
 rows.set(releaseKey(date),{releasedAt:'2026-12-07T23:59:00Z',editions:packet.editions.map(e=>({...e,articles:e.articles.map(a=>({...a,image:{...a.image,kind:'generated_illustration'}}))})),quizzes:Object.fromEntries(Array.from({length:12},(_,i)=>[i,{questions:[{},{},{}]}])),pdfs:Array.from({length:6},()=>({pages:2}))});
 const status=await publicationStatus(store,date);assert.equal(status.status,'published');assert.equal(status.onTime,true);assert.deepEqual(status.counts,{articles:12,images:12,questions:36,pdfs:6,twoPagePdfs:6});
});
