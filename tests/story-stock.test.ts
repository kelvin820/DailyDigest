import test from 'node:test';
import type {Edition} from '../config/editions';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {promptExecutionHash} from '../lib/editorial/prompt-snapshot';
import {nextPublicationAfter} from '../config/publication-cadence.mjs';
import {prepareScheduledJob} from '../lib/editorial/news-schedule';
import {publicationCatalog} from '../lib/publications/catalog';
import {claimPreparedStories,prepareStockStory,finishStockStory,type StoryStock} from '../lib/editorial/story-stock';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import {hash} from '../lib/pipeline/state.mjs';
import {newsPlanKey,newsRoundKey,emptyNewsPlan,defaultNewsSettings,type NewsRound,type NewsCandidate} from '../lib/editorial/news-config';
import {jobKey,canPublishWebJob,advanceWebJob,saveJob} from '../lib/editorial/web-jobs';
import type {TextModelProvider} from '../lib/providers/text';
import type {WebJob} from '../lib/editorial/web-types';
const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
const date=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
class Memory implements DocumentStore{
 rows=new Map<string,unknown>();async get<T>(k:string){return structuredClone(this.rows.get(k)??null) as T|null;}async create(k:string,v:unknown){if(this.rows.has(k))return false;this.rows.set(k,structuredClone(v));return true;}async compare(k:string,n:number,v:unknown){if((this.rows.get(k) as {version:number})?.version!==n)return false;this.rows.set(k,structuredClone(v));return true;}async list<T>(p:string){return [...this.rows].filter(([k])=>k.startsWith(p)).map(([,v])=>structuredClone(v) as T);}
}
const candidate=(i:number):NewsCandidate=>({id:'stock-candidate-'+i,sourceId:'bbc-world',publisher:'Publisher '+i,title:'Verified story '+i,url:'https://www.bbc.com/news/stock-'+i,publishedAt:new Date().toISOString(),excerpt:'Verified source',category:['world','science','culture','technology'][i%4] as NewsCandidate['category'],eventKey:'event-'+i,score:90-i});
function stock(i:number):StoryStock{
 const fact=structuredClone(packet.facts[i%4]);fact.story_id+='-'+i;
 const versions=Object.fromEntries(packet.editions.map(e=>{
  const a=structuredClone(e.articles[i%4]),r=packet.reviews.find(r=>r.storyId===a.storyId&&r.edition===e.edition)!;
  return [e.edition,{article:{...a,storyId:fact.story_id,vocabulary:[],image:{...a.image,kind:'generated_illustration'}},review:Object.fromEntries(Object.entries(r).filter(([field])=>!['storyId','edition'].includes(field)))}];
 })) as unknown as NonNullable<StoryStock['material']>['versions'];
 const material={fact,versions},at=new Date().toISOString();return {version:1,id:'stock-'+i,jobId:randomUUID(),candidate:candidate(i),status:'ready',createdAt:at,preparedAt:at,material,materialHash:hash(material)};
}
test('four prepared stories assemble twelve articles and twelve illustrations without model calls or duplicate consumption',async()=>{
 const prior=process.env.LLM_API_KEY;process.env.LLM_API_KEY='test-no-network';
 try{const store=new Memory();for(let i=0;i<4;i++)store.rows.set(WEB_PREFIX+'story-stock:stock-'+i,stock(i));
  const [id,concurrent]=await Promise.all([claimPreparedStories(store,date()),claimPreparedStories(store,date())]);assert.ok(id);assert.equal(concurrent,id);assert.equal((await store.list<WebJob>(WEB_PREFIX+'job:')).length,1);
  const job=(await store.get<WebJob>(jobKey(id)))!;assert.equal(job.editions.flatMap(e=>e.articles).length,12);assert.equal(Object.values(job.imageStates!).filter(s=>s==='done').length,12);assert.equal(job.usage.calls,0);assert.equal(canPublishWebJob(job),true);
  assert.equal(await claimPreparedStories(store,date()),id);assert.equal((await store.list<StoryStock>(WEB_PREFIX+'story-stock:')).filter(r=>r.claimedFor===date()).length,4);
 }finally{if(prior===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=prior;}
});
test('stock targets stop research when full; a corrupt prepared story cannot enter an issue',async()=>{
 const store=new Memory();for(let i=0;i<8;i++)store.rows.set(WEB_PREFIX+'story-stock:stock-'+i,stock(i));
 assert.deepEqual(await prepareStockStory(store,date(),Date.now(),{refresh:async()=>{throw Error('No research allowed');}}),{skip:'stock_full'});
 const bad=stock(0);bad.material!.fact.claims[0].text+=' changed';store.rows.clear();store.rows.set(WEB_PREFIX+'story-stock:stock-0',bad);
 for(let i=1;i<4;i++)store.rows.set(WEB_PREFIX+'story-stock:stock-'+i,stock(i));assert.equal(await claimPreparedStories(store,date()),undefined);
});
test('an upcoming issue waits for stock without starting another research or generation round',async()=>{
 const store=new Memory(),upcoming=nextPublicationAfter(date()),result=await prepareScheduledJob(store,upcoming,{waitForStock:true,refresh:async()=>{throw Error('No model research before the fallback window');}});
 assert.ok('waitingForStock' in result&&result.waitingForStock);assert.equal((await store.list<WebJob>(WEB_PREFIX+'job:')).length,0);
});
test('one stock story runs at a time; work is spaced and a failed candidate is not automatically purchased again',async()=>{
 const prior=process.env.LLM_API_KEY;process.env.LLM_API_KEY='test-no-network';
 try{const store=new Memory(),round:NewsRound={version:1,id:randomUUID(),issueDate:date(),createdAt:new Date().toISOString(),settings:defaultNewsSettings,status:'ready',candidates:[0,1,2,3,4].map(candidate),recommendedIds:[0,1,2,3].map(i=>candidate(i).id),failures:[],usage:{calls:0,inputTokens:0,outputTokens:0}};
  store.rows.set(newsRoundKey(round.id),round);store.rows.set(newsPlanKey(date()),{...emptyNewsPlan(date()),roundId:round.id});const now=Date.now();
  const first=await prepareStockStory(store,date(),now);assert.ok('id' in first);if(!('id' in first)||!first.id)throw Error('missing job');
  assert.deepEqual(await prepareStockStory(store,date(),now+15*60000),{skip:'story_in_progress'});
  await finishStockStory(store,first.id,'MODEL_FAILURE');assert.deepEqual(await prepareStockStory(store,date(),now+30*60000),{skip:'spacing'});
  const second=await prepareStockStory(store,date(),now+4*3600000);assert.ok('id' in second);const jobs=await store.list<WebJob>(WEB_PREFIX+'job:');assert.equal(jobs.length,2);assert.notEqual(jobs[0].storyStock!.candidateId,jobs[1].storyStock!.candidateId);assert.ok(jobs.every(j=>j.textProvider==='nvidia'&&j.usage.calls===0));
 }finally{if(prior===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=prior;}
});

test('a stock worker writes three levels in one request, waits before review, and reuses finished images',async()=>{
 const store=new Memory(),item=stock(0),id=item.jobId,fact=item.material!.fact;
 const job:WebJob={version:1,id,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),issueDate:date(),revision:1,status:'pending',kind:'generate',input:{kind:'news',issueDate:date(),roundId:randomUUID(),sourceIds:['a','b','c','d'],direction:'',imageGeneration:true,autoSelect:true},facts:[fact],model:'fixture',reviewerModel:'fixture',promptHash:'',imageSnapshots:{},imageStates:{},checkpoints:{},activeStep:null,lease:null,editions:[],drafts:[],reviews:[],pdfs:[],error:null,events:[],usage:{calls:0,inputTokens:0,outputTokens:0},storyStock:{id,candidateId:item.candidate.id},storyTask:{parentId:id,storyId:fact.story_id},writingMode:'story-batch-v1'};
 for(const [edition,v] of Object.entries(item.material!.versions)){job.imageSnapshots[edition+':'+fact.story_id]=v.article.image;job.imageStates![edition+':'+fact.story_id]='done';}
 const prompts={writer:await readFile('prompts/writer.v2.txt','utf8'),reviewer:await readFile('prompts/reviewer.v1.txt','utf8')};job.promptHash=promptExecutionHash(prompts);job.promptSnapshot=prompts;
 store.rows.set(jobKey(id),job);let calls=0;
 const provider:TextModelProvider={async generateStructured(r){calls++;const data=r.data as {targets:Record<string,unknown>};return {data:r.schema.parse(Object.fromEntries(Object.keys(data.targets).map(edition=>{
  const v=item.material!.versions[edition as Edition];
  return [edition,r.task==='review'?v.review:{headline:v.article.headline,body_paragraphs:v.article.bodyParagraphs}];
 }))),usage:{input_tokens:10,output_tokens:10}};}};
 let current=await advanceWebJob(store,id,{provider,maxModelSteps:1,deferPdfs:true});assert.equal(calls,1);assert.ok(current.waitUntil!>Date.now());
 await advanceWebJob(store,id,{provider,maxModelSteps:1});assert.equal(calls,1);
 delete current.waitUntil;await saveJob(store,current);current=await advanceWebJob(store,id,{provider,maxModelSteps:1});assert.equal(calls,2);assert.equal(current.storyPrepared,true);
 delete current.waitUntil;await saveJob(store,current);current=await advanceWebJob(store,id,{provider,maxModelSteps:1});assert.equal(current.status,'needs_review');assert.equal(calls,2);assert.equal(current.pdfs.length,0);
 store.rows.set(WEB_PREFIX+'story-stock:'+id,{...item,id,status:'preparing',material:undefined,materialHash:undefined});
 store.rows.set(WEB_PREFIX+'story-stock-control',{version:1,activeId:id,lastStartedAt:Date.now()-4*3600000});
 assert.deepEqual(await prepareStockStory(store,date()),{skip:'completed_story_recovered'});
 assert.equal((await store.get<StoryStock>(WEB_PREFIX+'story-stock:'+id))!.status,'ready');assert.equal(calls,2);
});
