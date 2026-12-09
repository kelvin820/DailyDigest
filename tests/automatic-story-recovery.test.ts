import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {publicationCatalog} from '../lib/publications/catalog';
import {hash} from '../lib/pipeline/state.mjs';
import {createWebJob,advanceWebJob,retryAutomaticNewsStory,jobKey,releaseKey,jobFingerprint} from '../lib/editorial/web-jobs';
import {publishScheduledJob} from '../lib/editorial/news-schedule';
import {defaultNewsSettings,newsRoundKey,newsPlanKey,emptyNewsPlan,type NewsRound,type NewsCandidate} from '../lib/editorial/news-config';
import {inspectPublication} from '../lib/editorial/publication-watchdog';
import {prepareStoryTasks,collectStoryTasks,storyProgress} from '../lib/editorial/story-tasks';
import {produceEditions} from '../lib/pipeline/editorial';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import type {WebJob,Checkpoint} from '../lib/editorial/web-types';
import type {TextModelProvider} from '../lib/providers/text';
import {fixtureQuestions} from './helpers/quizzes.mjs';

class Memory implements DocumentStore{
 rows=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.rows.get(key)??null) as T|null;}
 async create<T extends {version:number}>(key:string,value:T){if(this.rows.has(key))return false;this.rows.set(key,structuredClone(value));return true;}
 async compare<T extends {version:number}>(key:string,version:number,value:T){if((this.rows.get(key) as T)?.version!==version)return false;this.rows.set(key,structuredClone(value));return true;}
 async list<T>(prefix:string){return [...this.rows].filter(([key])=>key.startsWith(prefix)).map(([,v])=>structuredClone(v) as T);}
}
const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
const checkpoint=(input:unknown,output:unknown):Checkpoint=>({status:'success',inputHash:hash(input),output,outputHash:hash(output)});
async function setup(){
 const store=new Memory(),roundId=randomUUID(),id=randomUUID(),roles=['current','discovery','life','wildcard'] as const;
 const candidates:NewsCandidate[]=Array.from({length:8},(_,i)=>({id:hash('recovery-source-'+i),sourceId:'bbc-world',publisher:'Fixture '+i,title:'Verified story '+i,url:'https://www.bbc.com/news/fixture-'+i,publishedAt:packet.issueDate+'T00:00:00Z',excerpt:'Fixture',category:'world',eventKey:'event-'+i,score:80-i,
  angle:{hookZh:'已核對的故事亮點',takeawayZh:'已核對的具體收穫',evidenceQuote:'Fixture evidence only',roles:i%4===3?[]:[roles[i%4] as 'current'|'discovery'|'life'],ratings:{surprise:4,relevance:4,importance:4,story:4},readAt:new Date().toISOString(),contentHash:hash(i)}}));
 const round:NewsRound={version:1,id:roundId,purpose:'publication',issueDate:packet.issueDate,createdAt:new Date().toISOString(),settings:defaultNewsSettings,status:'ready',candidates,recommendedIds:candidates.slice(0,4).map(c=>c.id),recommendations:candidates.slice(0,4).map((c,i)=>({id:c.id,role:roles[i],reason:'fixture',fallback:false})),failures:[],usage:{calls:0,inputTokens:0,outputTokens:0}};
 store.rows.set(newsRoundKey(roundId),round);
 const priorKey=process.env.LLM_API_KEY;process.env.LLM_API_KEY='synthetic-recovery-key';
 let job:WebJob;
 try{job=await createWebJob(store,id,{kind:'news',learningVersion:'quiz-v1',issueDate:packet.issueDate,roundId,sourceIds:round.recommendedIds,autoSelect:true});}
 finally{if(priorKey===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=priorKey;}
 const facts=candidates.map((c,i)=>({...structuredClone(packet.facts[i%4]),story_id:'news-'+c.id.slice(0,24),event_key:c.eventKey!}));
 // These fixtures represent persisted, paid jobs using the pre-batch contract.
 delete job.writingMode;job.facts=facts.slice(0,4);
 for(const [i,c] of candidates.entries())job.checkpoints['intake:'+c.id]=checkpoint(c,facts[i]);
 store.rows.set(jobKey(id),structuredClone(job));
 return {store,id,job,round,facts};
}

test('a three-attempt rejection is replaced and the same job finishes all editions and publishes without rewriting accepted articles',async()=>{
 const {store,id,job:initial,round,facts}=await setup(),failedStory=facts[1].story_id,calls=new Map<string,number>();
 const provider:TextModelProvider={async generateStructured(r){
  const d=r.data as {fact:typeof facts[number];target?:string;article?:unknown};
  const index=facts.findIndex(f=>f.story_id===d.fact.story_id),edition=r.system.match(/Audience edition: ([a-z]+)/)?.[1];
  const key=d.fact.story_id+':'+(edition??d.target)+':'+r.task;calls.set(key,(calls.get(key)??0)+1);
  const a=packet.editions.find(e=>e.edition===edition)?.articles[index%4];
  const reject=d.fact.story_id===failedStory&&d.target==='A2';
  const result=r.task==='review'?{factual_status:reject?'needs_revision':'pass',level_fit:'suitable',suitability:'pass',issues:reject?[{severity:'major',span:'fixture',reason:'Injected unrecoverable wording',claim_ids:[],suggested_action:'replace'}]:[],publish_recommendation:reject?'revise':'pass',quiz_status:'pass',quiz_issues:[]}:
   {headline:a!.headline,body_paragraphs:a!.bodyParagraphs,vocabulary:a!.vocabulary,used_claim_ids:d.fact.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[],quiz:fixtureQuestions(a!)};
  return {data:r.schema.parse(result),usage:{input_tokens:10,output_tokens:10}};
 }};
 const render=async(j:WebJob,edition:'elementary'|'junior'|'senior')=>['color','ink'].map(mode=>({edition,mode:mode as 'color'|'ink',path:`web-editorial/${j.id}/${edition}-${mode}.pdf`,pages:2,sha256:'a'.repeat(64)}));
 let job=initial;
 for(let i=0;i<60&&job.status!=='needs_attention';i++)job=await advanceWebJob(store,id,{provider,maxModelSteps:3,render});
 assert.equal(job.error,`NEEDS_REVIEW:${failedStory}:junior`);
 const saved=structuredClone(job.checkpoints),usage=structuredClone(job.usage),beforeCalls=new Map(calls);
 job=await retryAutomaticNewsStory(store,id);
 assert.equal(job.status,'pending');assert.equal(job.facts.length,3);
 assert.equal(job.storyReplacements![0].to,round.candidates[5].id);assert.equal(job.storyReplacements![0].roleFallback,false);
 assert.deepEqual(job.usage,usage);
 // A replay after the saved replacement is a no-op, even across process reloads.
 assert.deepEqual(await retryAutomaticNewsStory(store,id),job);
 for(const [key,value] of Object.entries(saved))assert.deepEqual(job.checkpoints[key],value);
 for(let i=0;i<60&&!job.editions.length;i++)job=await advanceWebJob(store,id,{provider,maxModelSteps:3,render});
 assert.equal(job.editions.length,3);assert.equal(job.editions.flatMap(e=>e.articles).length,12);
 assert.deepEqual(job.facts.map(f=>f.story_id),[facts[0],facts[5],facts[2],facts[3]].map(f=>f.story_id));
 for(const [key,count] of beforeCalls)if(!key.startsWith(failedStory))assert.equal(calls.get(key),count,'accepted article was requested again: '+key);
 // Supply successful synthetic image results, then exercise normal PDF and release gates.
 for(const e of job.editions)for(const a of e.articles){a.image={...a.image,kind:'generated_illustration'};job.imageStates![e.edition+':'+a.storyId]='done';}
 store.rows.set(jobKey(id),structuredClone(job));
 for(let i=0;i<4&&job.status!=='needs_review';i++)job=await advanceWebJob(store,id,{provider,render});
 assert.equal(job.status,'needs_review');assert.equal(job.pdfs.length,6);
 const release=await publishScheduledJob(store,id,{pdfs:job.pdfs,releasedAt:new Date().toISOString(),fingerprint:jobFingerprint(job)});
 assert.equal(release.jobId,id);assert.equal(Object.keys(release.quizzes!).length,12);
 assert.equal((await retryAutomaticNewsStory(store,id)).storyReplacements!.length,1);
});

test('manual choices, published issues, live leases, unknown usage and non-editorial errors are never automatically replaced',async()=>{
 for(const guard of ['manual','published','lease','active','unknown','budget','campaign','assembled','quiz'] as const){
  const {store,id,job,facts}=await setup();job.status='needs_attention';job.error=`NEEDS_REVIEW:${facts[1].story_id}:junior`;
  if(guard==='manual'&&job.input.kind==='news')job.input.autoSelect=false;
  if(guard==='published')store.rows.set(releaseKey(job.issueDate),{jobId:id});
  if(guard==='lease')job.lease={owner:'other-worker',expiresAt:Date.now()+60000};
  if(guard==='active')job.activeStep='unknown-request';
  if(guard==='unknown')store.rows.set(WEB_PREFIX+'usage:'+job.issueDate,{reservations:[{jobId:id,status:'unknown'}]});
  if(guard==='unknown')job.activeUsageDay=job.issueDate;
  if(guard==='budget')job.error='BUDGET_EXCEEDED';
  if(guard==='campaign')job.campaignId=randomUUID();
  if(guard==='assembled')job.editions=structuredClone(packet.editions);
  if(guard==='quiz')job.quizRequest={id:randomUUID(),edition:'junior',storyId:facts[1].story_id,index:0,startAttempt:0};
  store.rows.set(jobKey(id),structuredClone(job));
  assert.deepEqual(await retryAutomaticNewsStory(store,id),job,guard);
 }
});

test('replacement prefers the same role, avoids duplicate events and stops at the per-slot and job limits',async()=>{
 for(const mode of ['duplicate','exhausted','slot-limit','job-limit'] as const){
  const {store,id,job,round,facts}=await setup();job.status='needs_attention';job.error=`NEEDS_REVIEW:${facts[1].story_id}:junior`;
  if(mode==='duplicate'){round.candidates[5].eventKey=round.candidates[0].eventKey;store.rows.set(newsRoundKey(round.id),round);}
  if(mode==='exhausted'){round.candidates=round.candidates.slice(0,4);store.rows.set(newsRoundKey(round.id),round);}
  if(mode==='slot-limit'||mode==='job-limit')job.storyReplacements=Array.from({length:mode==='slot-limit'?2:4},(_,i)=>({at:new Date().toISOString(),slot:mode==='slot-limit'?1:i,from:'old-'+i,to:'new-'+i,reason:'fixture',edition:'junior',roleFallback:false}));
  store.rows.set(jobKey(id),structuredClone(job));const result=await retryAutomaticNewsStory(store,id);
  if(mode==='duplicate'){assert.notEqual(result.storyReplacements!.at(-1)!.to,round.candidates[5].id);assert.equal(result.storyReplacements!.at(-1)!.roleFallback,true);}
  else assert.equal(result.error,mode==='exhausted'?'AUTO_STORY_SHORTLIST_EXHAUSTED':'AUTO_STORY_REPLACEMENT_LIMIT');
 }
});

test('an interrupted replacement is replayable and a failed daily workflow is recovered by the watchdog',async()=>{
 const {store,id,job,facts,round}=await setup();job.status='needs_attention';job.error=`NEEDS_REVIEW:${facts[1].story_id}:junior`;
 store.rows.set(jobKey(id),structuredClone(job));
 const compare=store.compare.bind(store);let failOnce=true;
 store.compare=async(key,version,value)=>{if(key===jobKey(id)&&failOnce){failOnce=false;return false;}return compare(key,version,value);};
 await assert.rejects(()=>retryAutomaticNewsStory(store,id),/JOB_CONFLICT/);
 assert.deepEqual(await store.get(jobKey(id)),job);
 store.rows.set(newsPlanKey(job.issueDate),{...emptyNewsPlan(job.issueDate),jobId:id,runId:'failed-run',roundId:round.id,selectedBy:'llm',selectedIds:round.recommendedIds});
 let starts=0;
 const services={now:Date.parse(job.issueDate+'T10:00:00+08:00'),runStatus:async()=>starts?'running':'failed',start:async()=>{starts++;return 'recovery-run';}};
 assert.equal((await inspectPublication(store,job.issueDate,services)).status,'recovering');assert.equal(starts,1);
 const recovered=(await store.get<WebJob>(jobKey(id)))!;
 assert.equal(recovered.status,'pending');assert.equal(recovered.storyReplacements!.length,1);assert.deepEqual(recovered.usage,job.usage);
 assert.equal((await inspectPublication(store,job.issueDate,services)).status,'running');assert.equal(starts,1);
});

test('independent story jobs preserve reusable checkpoints and aggregate usage exactly once across two concurrent workers',async()=>{
 const {store,id,facts}=await setup();
 // Persisted jobs from before the migration retain the original paid checkpoint contract.
 const legacy=(await store.get<WebJob>(jobKey(id)))!;delete legacy.writingMode;store.rows.set(jobKey(id),legacy);
 const children=(await prepareStoryTasks(store,id))!;
 assert.equal(children.length,4);assert.deepEqual(await prepareStoryTasks(store,id),children);
 let calls=0;
 const provider:TextModelProvider={async generateStructured(r){calls++;const d=r.data as {fact:typeof facts[number]},index=facts.findIndex(f=>f.story_id===d.fact.story_id)%4,edition=r.system.match(/Audience edition: ([a-z]+)/)?.[1],a=packet.editions.find(e=>e.edition===edition)?.articles[index];
  return {data:r.schema.parse(r.task==='review'?{factual_status:'pass',level_fit:'suitable',suitability:'pass',issues:[],publish_recommendation:'pass',quiz_status:'pass',quiz_issues:[]}:{headline:a!.headline,body_paragraphs:a!.bodyParagraphs,vocabulary:a!.vocabulary,used_claim_ids:d.fact.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[],quiz:fixtureQuestions(a!)}),usage:{input_tokens:10,output_tokens:10}};
 }};
 for(let offset=0;offset<4;offset+=2)await Promise.all(children.slice(offset,offset+2).map(async childId=>{
  let child=(await store.get<WebJob>(jobKey(childId)))!;
  for(let i=0;i<12&&!child.storyPrepared;i++)child=await advanceWebJob(store,childId,{provider,maxModelSteps:3});
  assert.equal(child.storyPrepared,true);assert.equal(child.editions.length,0);
  for(const e of packet.editions){const slot=e.edition+':'+child.storyTask!.storyId;child.imageSnapshots[slot]=e.articles[0].image;child.imageStates![slot]='done';}
  child.status='needs_review';child.usage={calls:6,inputTokens:60,outputTokens:60};store.rows.set(jobKey(childId),child);
 }));
 assert.equal(calls,24);const parent=(await store.get<WebJob>(jobKey(id)))!;
 assert.deepEqual(await storyProgress(store,parent),{articles:12,imagesDone:12,imagesFailed:0});
 await collectStoryTasks(store,id);const collected=(await store.get<WebJob>(jobKey(id)))!;assert.equal(collected.usage.calls,24);
 await collectStoryTasks(store,id);assert.equal((await store.get<WebJob>(jobKey(id)))!.usage.calls,24);
 const assembled=await advanceWebJob(store,id,{provider,maxModelSteps:3});assert.equal(assembled.editions.length,3);assert.equal(calls,24);
});

test('a localized review correction changes only the identified paragraph and reuses the other article fields',async()=>{
 const cache=new Map<string,unknown>(),story=packet.facts[0];let writes=0,patches=0,reviews=0;
 const provider:TextModelProvider={async generateStructured(r){const d=r.data as {fact:typeof story;articleBodyRepair?:boolean;affected?:number[];article?:{body_paragraphs:string[]}};
  if(d.articleBodyRepair){patches++;assert.deepEqual(d.affected,[0]);return {data:r.schema.parse({paragraphs:[{index:0,text:d.article!.body_paragraphs[0]}]}),usage:{input_tokens:1,output_tokens:1}};}
  if(r.task==='review'){reviews++;return {data:r.schema.parse({factual_status:reviews===1?'needs_revision':'pass',level_fit:'suitable',suitability:'pass',issues:reviews===1?[{severity:'major',span:packet.editions[0].articles[0].bodyParagraphs[0],reason:'Injected local correction',claim_ids:[],suggested_action:'Repair only this paragraph'}]:[],publish_recommendation:reviews===1?'revise':'pass'}),usage:{input_tokens:1,output_tokens:1}};}
  writes++;const edition=r.system.match(/Audience edition: ([a-z]+)/)![1],a=packet.editions.find(e=>e.edition===edition)!.articles[0];return {data:r.schema.parse({headline:a.headline,body_paragraphs:a.bodyParagraphs,vocabulary:a.vocabulary,used_claim_ids:story.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[]}),usage:{input_tokens:1,output_tokens:1}};
 }};
 const result=await produceEditions({facts:packet.facts,prepareStoryId:story.story_id,issueDate:packet.issueDate,revision:1,provider,writerModel:'fixture',reviewerModel:'fixture',store:{get:async key=>cache.get(key),set:async(key,value)=>{cache.set(key,value);}}});
 assert.equal(result.editions.length,0);assert.equal(writes,3);assert.equal(patches,1);assert.equal(reviews,4);
 const output=(cache.get(story.story_id+':elementary:accepted:0') as Checkpoint).output as {article:{headline:string;vocabulary:unknown}};
 assert.equal(output.article.headline,packet.editions[0].articles[0].headline);assert.deepEqual(output.article.vocabulary,packet.editions[0].articles[0].vocabulary);
});
