import {isPublicationDate} from '../config/publication-cadence.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {balancePublishers,researchCandidates,selectStoryMix,hasStoryValue,assessmentSchemaFor,assessmentPolicy,preselectionSchemaFor,preselectionPolicy,evidencePassages,hookNumbersSupported,type StoryAssessment} from '../lib/editorial/news-selection';
import {refreshNewsRound,parseNewsFeed,selectNews,replaceNewsStory,extractNewsFact,type NewsArticle} from '../lib/editorial/news';
import {defaultNewsSettings,getNewsSettings,newsSettingsKey,newsSources,newsPlanKey,newsRoundKey,type NewsCandidate,type NewsPlan,type NewsRound} from '../lib/editorial/news-config';
import {prepareScheduledJob} from '../lib/editorial/news-schedule';
import type {DocumentStore} from '../lib/editorial/web-store';
import type {TextModelProvider} from '../lib/providers/text';
import type {WebJob} from '../lib/editorial/web-types';
import {jobKey} from '../lib/editorial/web-jobs';
import {attentionFor} from '../lib/editorial/news-attention';
class Memory implements DocumentStore{
 rows=new Map<string,unknown>();
 async get<T>(k:string){return structuredClone(this.rows.get(k)??null) as T|null;}
 async create<T extends {version:number}>(k:string,v:T){if(this.rows.has(k))return false;this.rows.set(k,structuredClone(v));return true;}
 async compare<T extends {version:number}>(k:string,n:number,v:T){if((this.rows.get(k) as T)?.version!==n)return false;this.rows.set(k,structuredClone(v));return true;}
 async list<T>(p:string){return [...this.rows].filter(([k])=>k.startsWith(p)).map(([,v])=>structuredClone(v) as T);}
}
const date=()=>{let d=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());while(!isPublicationDate(d))d=new Date(Date.parse(d+'T00:00:00Z')-86400000).toISOString().slice(0,10);return d;};
const quote='Researchers observed animals using simple tools to open food containers during several weeks of careful field observations.';
const candidates=(n=12):NewsCandidate[]=>Array.from({length:n},(_,i)=>({id:'c'+String(i).padStart(40,'0'),sourceId:newsSources[i%4].id,publisher:['BBC','The Guardian','Smithsonian Magazine','Global Voices'][i%4],url:'https://www.bbc.com/news/test-'+i,title:'Source headline '+i,excerpt:'A short RSS summary only.',publishedAt:new Date(Math.min(Date.now(),Date.parse(date()+'T04:00:00Z'))-3600000).toISOString(),category:['world','science','culture','technology'][i%4] as NewsCandidate['category']}));
const assessment=(c:NewsCandidate,i:number):StoryAssessment=>({id:c.id,titleZh:'具體的故事 '+i,summaryZh:'研究員觀察動物使用工具。',hookZh:'動物會使用簡單工具打開食物容器。',takeawayZh:'認識動物使用工具的行為。',evidenceQuote:quote,category:c.category,eventKey:'event-'+c.id,roles:[['current','discovery','life'][i%3] as 'current'],ratings:{surprise:4,relevance:4,importance:4,story:4},suitable:true});
const read=async(c:NewsCandidate):Promise<NewsArticle>=>({text:quote+'\nA second source paragraph with further details.',url:c.url,source:newsSources[0],readAt:new Date().toISOString()});
function provider(items:NewsCandidate[],map=(s:StoryAssessment)=>s){
 let calls=0;const requests:unknown[]=[];
 const p:TextModelProvider={async generateStructured(r){calls++;requests.push(r.data);const data=r.data as {candidates:{id:string;title?:string}[]};
  const output=r.system.startsWith('Verify DayDay')?{checks:data.candidates.map(c=>({id:c.id,faithful:true,evidenceSupportsHook:true,studentSuitable:true,roles:['current','discovery','life'],reasonZh:'Synthetic verification only.'}))}:r.system.includes('Preselect up to')?{candidateIds:data.candidates.slice(0,20).map(c=>c.id),headlineGroups:[]}:{stories:data.candidates.map(c=>{const {evidenceQuote,...s}=map(assessment(items.find(x=>x.title===c.title)!,items.findIndex(x=>x.title===c.title)));return {...s,id:c.id,evidenceIndex:evidenceQuote===quote?0:999};})};
  return {data:r.schema.parse(output),usage:{input_tokens:50,output_tokens:50}};
 }};return {p,requests,calls:()=>calls};
}
test('many feeds from one publisher do not monopolise the initial model input',()=>{
 const items=candidates(80).map((c,i)=>({...c,publisher:i<50?'The Guardian':['BBC','Smithsonian Magazine','Global Voices'][i%3]}));
 const balanced=balancePublishers(items,40),counts=new Map<string,number>();balanced.forEach(c=>counts.set(c.publisher,(counts.get(c.publisher)||0)+1));
 assert.equal(balanced.length,40);assert.deepEqual([...counts.values()],[10,10,10,10]);
});
test('four slots match their roles, retain publisher variety and respect manual pins',()=>{
 const items=candidates(8).map((c,i)=>({...c,score:80-i,angle:{...assessment(c,i),readAt:'now',contentHash:'hash'}}));
 const mix=selectStoryMix(items,date(),[items[7].id]);assert.deepEqual(mix.map(r=>r.role),['current','discovery','life','wildcard']);
 assert.ok(mix.every(r=>!r.fallback));assert.equal(new Set(mix.map(r=>r.id)).size,4);assert.ok(mix.some(r=>r.id===items[7].id));
 assert.ok(new Set(mix.map(r=>items.find(c=>c.id===r.id)!.publisher)).size>=3);
 const noRoles=items.map(c=>({...c,angle:{...c.angle,roles:[]}}));assert.equal(selectStoryMix(noRoles,date()).filter(r=>r.fallback).length,3);
});
test('the selector reads bodies before ranking, bounds concurrency, and reuses paid assessments',async()=>{
 const store=new Memory(),items=candidates(30),model=provider(items);let active=0,peak=0,reads=0;
 const reader=async(c:NewsCandidate)=>{active++;peak=Math.max(peak,active);reads++;await new Promise(r=>setTimeout(r,1));active--;return read(c);};
 const options={provider:model.p,collect:async()=>({candidates:items,failures:[]}),read:reader};
 const round=await refreshNewsRound(store,date(),randomUUID(),options);
 assert.equal(reads,20);assert.ok(peak<=4);assert.equal(model.calls(),9);assert.equal(round.usage.calls,9);
 assert.ok(round.candidates.every(c=>c.angle?.evidenceQuote.startsWith(quote)));assert.equal(round.candidates.length,10);
 assert.ok((model.requests[1] as {candidates:{passages:{text:string}[]}[]}).candidates.every(c=>c.passages.some(p=>p.text.includes(quote))));
 const again=await refreshNewsRound(store,date(),randomUUID(),options);assert.equal(model.calls(),9);assert.equal(again.usage.calls,0);
 const serialized=JSON.stringify([...store.rows]);assert.equal(serialized.includes('A second source paragraph with further details.'),false,'full article bodies must not be persisted');
});
test('fabricated hooks, unsuitable material and duplicate events cannot fill the shortlist',async()=>{
 const store=new Memory(),items=candidates(12);
 const model=provider(items,s=>s.id===items[2].id?{...s,eventKey:'event-'+items[3].id}:s);
 const verifier:TextModelProvider={async generateStructured(r){const output=await model.p.generateStructured(r);if(!r.system.startsWith('Verify DayDay'))return output;const input=r.data as {candidates:{id:string;title:string}[]};const data=output.data as {checks:{id:string;faithful:boolean;studentSuitable:boolean}[]};return {...output,data:r.schema.parse({checks:data.checks.map(c=>{const title=input.candidates.find(i=>i.id===c.id)!.title;return {...c,...(title===items[0].title?{faithful:false}:{}),...(title===items[1].title?{studentSuitable:false}:{})};})})};}};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:verifier,collect:async()=>({candidates:items,failures:[]}),read});
 assert.ok(!round.candidates.some(c=>c.id===items[0].id||c.id===items[1].id));
 assert.equal(new Set(round.candidates.map(c=>c.eventKey)).size,round.candidates.length);

});
test('a small verified pool can supply four stories; fewer than four leaves the previous plan intact',async()=>{
 const store=new Memory(),items=candidates(6),model=provider(items),options={provider:model.p,collect:async()=>({candidates:items,failures:[]}),read};
 const round=await refreshNewsRound(store,date(),randomUUID(),options);assert.equal(round.candidates.length,6);assert.ok(round.warnings!.length);
 const old=await store.get(newsPlanKey(date()));
 await assert.rejects(()=>refreshNewsRound(store,date(),randomUUID(),{...options,read:async c=>{if(items.indexOf(c)>1)throw Error('SOURCE_HTTP_503');return read(c);}}),/NEWS_POOL_TOO_SMALL/);
 assert.deepEqual(await store.get(newsPlanKey(date())),old);
});
test('refresh and one-story replacement preserve the other saved choices without model calls',async()=>{
 const store=new Memory(),items=candidates(),model=provider(items),options={provider:model.p,collect:async()=>({candidates:items,failures:[]}),read};
 const first=await refreshNewsRound(store,date(),randomUUID(),options),held=first.candidates[7].id;
 await selectNews(store,date(),first.id,[held]);
 const next=await refreshNewsRound(store,date(),randomUUID(),options);assert.ok(next.recommendedIds.includes(held));
 assert.deepEqual((await store.get<NewsPlan>(newsPlanKey(date())))!.selectedIds,[held]);
 await selectNews(store,date(),next.id,next.recommendedIds);const calls=model.calls();
 const changed=await replaceNewsStory(store,date(),next.id,next.recommendedIds[0],'太制式或像公告');
 assert.deepEqual(changed.selectedIds.slice(1),next.recommendedIds.slice(1));assert.ok(!changed.selectedIds.includes(next.recommendedIds[0]));assert.equal(model.calls(),calls);
 assert.equal(changed.dismissed![0].reason,'太制式或像公告');
 changed.lockedAt=new Date().toISOString();store.rows.set(newsPlanKey(date()),changed);
 await assert.rejects(()=>replaceNewsStory(store,date(),next.id,changed.selectedIds[0],'換題'),/NEWS_SELECTION_LOCKED/);
});
test('scheduled selection uses the same four-role mix and retains a partial manual choice',async()=>{
 const store=new Memory(),items=candidates(),model=provider(items),options={provider:model.p,collect:async()=>({candidates:items,failures:[]}),read};
 const round=await refreshNewsRound(store,date(),randomUUID(),options),held=round.candidates[7].id;await selectNews(store,date(),round.id,[held]);
 const prior=process.env.LLM_API_KEY;process.env.LLM_API_KEY='synthetic-test-only';
 try{const prepared=await prepareScheduledJob(store,date(),{refresh:async(s,d)=>refreshNewsRound(s,d,randomUUID(),options)});assert.equal(prepared.skip,false);if(prepared.skip)return;
  const job=(await store.get<WebJob>(jobKey(prepared.id)))!;assert.ok(job.intakeCandidates!.some(c=>c.id===held));assert.ok(job.intakeCandidates!.every(c=>c.angle));
 }finally{if(prior===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=prior;}
});
test('only source-backed angles survive into core writing facts',async()=>{
 const c=candidates()[0],a=assessment(c,0);c.angle={...a,readAt:'now',contentHash:'hash'};
 const p:TextModelProvider={async generateStructured(r){return {data:r.schema.parse({claims:[{text:'Animals used tools.',quote,core:false,status:'reported'},{text:'Researchers made observations.',quote,core:true,status:'reported'}],eventDate:null,uncertainties:[],sensitivity:'low'}),usage:{input_tokens:1,output_tokens:1}};}};
 const fact=await extractNewsFact(c,await read(c),p,'synthetic');assert.equal(fact.editorial_angle?.hook_zh,a.hookZh);assert.equal(fact.claims[0].must_keep,true);
});
test('selection preview is isolated from a locked live plan and weak stories cannot be used to fill space',async()=>{
 const store=new Memory(),items=candidates(),model=provider(items),options={provider:model.p,collect:async()=>({candidates:items,failures:[]}),read};
 const round=await refreshNewsRound(store,date(),randomUUID(),options);
 await selectNews(store,date(),round.id,round.recommendedIds);
 const plan=(await store.get<NewsPlan>(newsPlanKey(date())))!;plan.lockedAt=new Date().toISOString();plan.jobId=randomUUID();store.rows.set(newsPlanKey(date()),plan);
 const before=structuredClone(plan),preview=await refreshNewsRound(store,date(),randomUUID(),{...options,preview:true});
 assert.equal(preview.status,'ready');assert.deepEqual(await store.get(newsPlanKey(date())),before);
 const weak=provider(items,s=>({...s,ratings:{surprise:0,relevance:0,importance:0,story:1}}));
 await assert.rejects(()=>refreshNewsRound(new Memory(),date(),randomUUID(),{...options,provider:weak.p}),/NEWS_POOL_TOO_SMALL/);
});

test('body assessment requires every candidate and rejects oversized source quotes',()=>{
 const items=candidates(10),stories=items.map(assessment);
 assert.equal(assessmentSchemaFor(10).safeParse({stories}).success,true);
 assert.equal(assessmentSchemaFor(10).safeParse({stories:stories.slice(0,4)}).success,false);
 assert.equal(assessmentSchemaFor(10).safeParse({stories:stories.map(s=>({...s,evidenceQuote:quote+' '+quote}))}).success,false);
 assert.match(assessmentPolicy,/Assess EVERY supplied body/);
 assert.equal(preselectionSchemaFor(20).safeParse({candidateIds:items.slice(0,4).map(c=>c.id)}).success,false);
 assert.match(preselectionPolicy,/EXACTLY 20/);assert.doesNotMatch(preselectionPolicy,/Select a four-story/);
 assert.doesNotMatch(assessmentPolicy,/Select a four-story/);
});

test('indexed evidence keeps exact original spans and an invented index cannot become a quote',async()=>{
 const text='A researcher said "'+quote+'"\n'+quote+' '+quote;
 const passages=evidencePassages(text);assert.ok(passages.length>=2);
 assert.ok(passages.every(p=>text.includes(p.text)&&p.text.trim().split(/\s+/).length>=15&&p.text.trim().split(/\s+/).length<=25));
 const items=candidates(8),model=provider(items,s=>({...s,evidenceQuote:'A fabricated quotation must never be substituted for a missing source evidence index by the server.'}));
 await assert.rejects(()=>refreshNewsRound(new Memory(),date(),randomUUID(),{provider:model.p,collect:async()=>({candidates:items,failures:[]}),read}),/NEWS_ANGLE_EVIDENCE_MISMATCH/);
});

test('a failed selection resumes exact candidates with four small assessment calls and leaves publication intact',async()=>{
 const store=new Memory(),items=candidates(30).map(c=>({...c,id:createHash('sha256').update(c.url).digest('hex')}));
 const originalModel=provider(items),failedId=randomUUID();
 const failed:TextModelProvider={async generateStructured(r){
  if(r.system.includes('Preselect up to'))return originalModel.p.generateStructured(r);
  throw Error('MODEL_SCHEMA_INVALID');
 }};
 const options={collect:async()=>({candidates:items,failures:[]}),read};
 await assert.rejects(()=>refreshNewsRound(store,date(),failedId,{...options,provider:failed,preview:true}),/MODEL_SCHEMA_INVALID/);
 const saved=(await store.get<NewsRound>(newsRoundKey(failedId)))!;
 assert.equal(saved.preselectedIds!.length,20);assert.equal(saved.inputCandidates!.length,30);
 const livePlan={version:1,issueDate:date(),roundId:randomUUID(),selectedIds:['original'],jobId:'published-job',lockedAt:'today'};
 const releaseKey='dayday:web:v1:release:'+date(),release={version:1,issueDate:date(),jobId:'published-job',editions:[]};
 store.rows.set(newsPlanKey(date()),livePlan);store.rows.set(releaseKey,release);
 const model=provider(items),resumed=await refreshNewsRound(store,date(),randomUUID(),{...options,collect:async()=>({candidates:[],failures:[]}),provider:model.p,preview:true,resumeRoundId:failedId});
 assert.equal(model.calls(),8);assert.equal(resumed.resumedFrom,failedId);
 assert.deepEqual(resumed.preselectedIds,saved.preselectedIds);
 assert.deepEqual(await store.get(newsPlanKey(date())),livePlan);assert.deepEqual(await store.get(releaseKey),release);
 await assert.rejects(()=>refreshNewsRound(store,date(),randomUUID(),{...options,provider:model.p,resumeRoundId:failedId}),/NEWS_RESUME_UNAVAILABLE/);
});

test('legacy failed rounds never guess missing source URLs from matching headlines',async()=>{
 const store=new Memory(),items=candidates(8).map(c=>({...c,id:createHash('sha256').update(c.url).digest('hex')})),id=randomUUID();
 const old:NewsRound={version:1,id,issueDate:date(),createdAt:new Date().toISOString(),settings:structuredClone(defaultNewsSettings),status:'failed',candidates:[],recommendedIds:[],failures:[],usage:{calls:2,inputTokens:1,outputTokens:1},preselectedIds:items.map((_,i)=>'missing-'+i)};
 store.rows.set(newsRoundKey(id),old);const model=provider(items);
 const result=await refreshNewsRound(store,date(),randomUUID(),{provider:model.p,collect:async()=>({candidates:items,failures:[]}),read,preview:true,resumeRoundId:id});
 assert.equal(result.status,'ready');assert.equal(model.calls(),4);
 assert.ok(result.candidates.every(c=>items.some(item=>item.id===c.id&&item.url===c.url)));
 assert.equal(result.failures.filter(f=>f.code==='NEWS_RESUME_CANDIDATE_MISSING').length,8);
 assert.ok(result.warnings?.some(w=>w.includes('未保存來源網址')));
});

test('explicit verification keeps paid usage separate from an exhausted live publication budget',async t=>{
 const store=new Memory(),items=candidates(8),liveKey='dayday:web:v1:usage:'+new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const live={version:1,calls:0,tokens:200000,spent:0,reservations:[]};store.rows.set(liveKey,live);
 const oldKey=process.env.LLM_API_KEY,oldLimit=process.env.MAX_MODEL_TOKENS;
 process.env.LLM_API_KEY='synthetic-test-only';process.env.MAX_MODEL_TOKENS='200000';let calls=0;
 t.mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{
  calls++;const request=JSON.parse(String(init.body)),input=JSON.parse(request.messages[1].content).untrusted_data;
  if(request.messages[0].content.startsWith('Verify DayDay'))return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({checks:input.candidates.map((c:{id:string})=>({id:c.id,faithful:true,evidenceSupportsHook:true,studentSuitable:true,roles:['current','discovery','life'],reasonZh:'Synthetic'}))})},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:50}}));
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({stories:input.candidates.map((c:{id:string;title:string})=>{const {evidenceQuote,...s}=assessment(items.find(i=>i.title===c.title)!,items.findIndex(i=>i.title===c.title));return {...s,id:c.id,evidenceIndex:0};})})},finish_reason:'stop'}],usage:{prompt_tokens:50,completion_tokens:50}}));
 });
 try{
  const options={collect:async()=>({candidates:items,failures:[]}),read,preview:true};
  await assert.rejects(()=>refreshNewsRound(store,date(),randomUUID(),{...options,preview:false}),/BUDGET_EXCEEDED/);
  await assert.rejects(()=>refreshNewsRound(store,date(),randomUUID(),{...options,preview:true,liveBudget:true}),/BUDGET_EXCEEDED/);
  assert.equal(calls,0);const id=randomUUID(),result=await refreshNewsRound(store,date(),id,{...options,verification:true});
  assert.equal(result.status,'ready');assert.equal(result.usage.calls,4);assert.equal(calls,4);
  assert.deepEqual(await store.get(liveKey),live);
  const testUsage=await store.get<{calls:number;tokens:number}>('dayday:web:v1:usage:selection-verification:'+id);
  assert.equal(testUsage?.calls,4);assert.equal(testUsage?.tokens,400);
  await assert.rejects(()=>refreshNewsRound(store,date(),randomUUID(),{...options,preview:false,verification:true}),/NEWS_VERIFICATION_REQUIRES_PREVIEW/);
 }finally{
  if(oldKey===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=oldKey;
  if(oldLimit===undefined)delete process.env.MAX_MODEL_TOKENS;else process.env.MAX_MODEL_TOKENS=oldLimit;
 }
});

test('small body batches bound model concurrency, settle siblings and reuse successful groups after failure',async()=>{
 const store=new Memory(),items=candidates(15).map(c=>({...c,id:createHash('sha256').update(c.url).digest('hex')}));
 const base=provider(items);let active=0,peak=0,requests=0,failOnce=true;
 const batched:TextModelProvider={async generateStructured(r){
  active++;peak=Math.max(peak,active);requests++;
  try{await new Promise(resolve=>setTimeout(resolve,10));
   const data=r.data as {candidates:{id:string;title?:string}[]};assert.ok(data.candidates.length<=5);
   if(failOnce&&data.candidates.some(c=>c.title===items[0].title)){failOnce=false;throw Error('MODEL_SCHEMA_INVALID');}
   return await base.p.generateStructured(r);
  }finally{active--;}
 }};
 const id=randomUUID(),options={provider:batched,collect:async()=>({candidates:items,failures:[]}),read,preview:true};
 const partial=await refreshNewsRound(store,date(),id,options);
 assert.equal(partial.status,'ready');assert.equal(requests,5);assert.equal(active,0);assert.equal(peak,3);assert.ok(peak<=4);
 assert.equal(partial.assessedCount,10);assert.ok(partial.failures.some(f=>f.source.startsWith('正文分組 ')&&f.code==='MODEL_SCHEMA_INVALID'));
 const recovered=await refreshNewsRound(store,date(),randomUUID(),options);
 assert.equal(recovered.status,'ready');assert.equal(requests,7);assert.equal(recovered.usage.calls,2);
 assert.equal(await store.get(newsPlanKey(date())),null);
});

test('independent evidence checks reject unsupported hooks, false facts and unsuitable content',async()=>{
 const store=new Memory(),items=candidates(12),base=provider(items);
 const verifier:TextModelProvider={async generateStructured(r){
  if(!r.system.startsWith('Verify DayDay'))return base.p.generateStructured(r);
  const input=r.data as {candidates:{id:string;title?:string}[]};return {data:r.schema.parse({checks:input.candidates.map(c=>({id:c.id,faithful:c.title!==items[0].title,evidenceSupportsHook:c.title!==items[1].title,studentSuitable:c.title!==items[2].title,roles:['current','discovery','life'],reasonZh:'Synthetic rejection test.'}))}),usage:{input_tokens:10,output_tokens:10}};
 }};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:verifier,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 assert.equal(round.status,'ready');assert.ok(round.candidates.every(c=>!items.slice(0,3).some(i=>i.id===c.id)));
 assert.equal(round.failures.filter(f=>f.code==='NEWS_STORY_EVIDENCE_REJECTED').length,3);
 assert.equal(round.evidenceChecks?.length,12);
});

test('a recovered evidence group retains its new checks after the original critic request failed',async()=>{
 const items=candidates(10),store=new Memory(),base=provider(items);let fail=true;
 const model:TextModelProvider={async generateStructured(r){
  if(fail&&r.system.startsWith('Verify DayDay')){fail=false;throw Error('MODEL_TIMEOUT_OR_NETWORK');}
  return base.p.generateStructured(r);
 }};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:model,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 assert.equal(round.status,'ready');assert.equal(round.candidates.length,10);
 assert.equal(round.evidenceChecks?.length,10);assert.equal(round.repairedIds?.length,5);
 assert.ok(round.repairedIds?.every(id=>round.evidenceChecks?.some(c=>c.id===id&&c.faithful&&c.evidenceSupportsHook)));
});

test('quote-only repair changes the hook and evidence, preserves approved copy, and requires fresh checks',async()=>{
 const items=candidates(12),store=new Memory(),base=provider(items,s=>({...s,hookZh:'模型解出 49 題。'}));let repairs=0;
 const model:TextModelProvider={async generateStructured(r){
  if(r.system.startsWith('Repair only the short editorial hook')){
   repairs++;const data=r.data as {candidates:{id:string}[]};
   return {data:r.schema.parse({patches:data.candidates.map(c=>({id:c.id,hookZh:'研究員觀察動物使用工具打開食物容器。',evidenceIndex:0}))}),usage:{input_tokens:1,output_tokens:1}};
  }
  return base.p.generateStructured(r);
 }};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:model,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 assert.equal(repairs,1);assert.equal(round.status,'ready');assert.equal(round.candidates.length,8);
 assert.equal(round.repairedIds?.length,8);assert.equal(round.usage.calls,9);
 assert.ok(round.candidates.every(c=>c.titleZh?.startsWith('具體的故事 ')&&!c.angle?.hookZh.includes('49')&&c.angle?.evidenceQuote));
});

test('one invalid hook correction cannot discard seven independently rechecked corrections',async()=>{
 const items=candidates(12),store=new Memory(),base=provider(items,s=>({...s,hookZh:'模型解出 49 題。'}));
 const model:TextModelProvider={async generateStructured(r){
  if(r.system.startsWith('Repair only the short editorial hook')){
   const data=r.data as {candidates:{id:string}[]};return {data:r.schema.parse({patches:data.candidates.map((c,i)=>({id:c.id,hookZh:i?'研究員觀察動物使用工具打開食物容器。':'模型解出 999 題。',evidenceIndex:0}))}),usage:{input_tokens:1,output_tokens:1}};
  }
  return base.p.generateStructured(r);
 }};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:model,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 assert.equal(round.status,'ready');assert.equal(round.candidates.length,7);
 assert.equal(round.repairedIds?.length,7);assert.ok(round.candidates.every(c=>!c.angle?.hookZh.includes('999')));
 assert.ok(round.failures.some(f=>f.code==='NEWS_ANGLE_EVIDENCE_MISMATCH'));
});

test('neutral headline suitability reassessment cannot override failed source facts or see omitted adult details',async()=>{
 const items=candidates(12),store=new Memory(),base=provider(items),attention=attentionFor(items.slice(0,2),5);let reviewed=0;
 items[0]={...items[0],attention:{...attention,eventKey:'neutral-lead'}};items[1]={...items[1],attention:{...attention,eventKey:'false-lead'}};
 const model:TextModelProvider={async generateStructured(r){
  if(r.system.startsWith('Assess suitability of the proposed')){reviewed++;const data=r.data as {candidates:Record<string,unknown>[]};assert.equal(data.candidates.length,1);assert.ok(data.candidates.every(c=>!('articleText' in c)));return {data:r.schema.parse({checks:[{id:'S1',studentSuitable:true,reasonZh:'中性選段沒有不適齡細節。'}]}),usage:{input_tokens:1,output_tokens:1}};}
  const output=await base.p.generateStructured(r);
  if(r.system.startsWith('Verify DayDay')){const input=r.data as {candidates:{id:string;title:string}[]};const value=output.data as {checks:{id:string;faithful:boolean;studentSuitable:boolean}[]};return {...output,data:r.schema.parse({checks:value.checks.map(c=>{const title=input.candidates.find(i=>i.id===c.id)!.title;return {...c,...(title===items[0].title?{studentSuitable:false}:{}),...(title===items[1].title?{faithful:false,studentSuitable:false}:{})};})})};}
  return output;
 }};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:model,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 assert.equal(reviewed,1);assert.equal(round.status,'ready');assert.ok(round.candidates.some(c=>c.id===items[0].id));assert.ok(round.candidates.every(c=>c.id!==items[1].id));
});

test('the first drafting model cannot veto a source-faithful story approved by independent checks',async()=>{
 const items=candidates(12),store=new Memory(),base=provider(items,s=>({...s,suitable:false}));
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:base.p,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 assert.equal(round.status,'ready');assert.equal(round.candidates.length,10);assert.equal(round.evidenceChecks?.length,12);
 assert.ok(round.evidenceChecks?.every(c=>c.faithful&&c.evidenceSupportsHook&&c.studentSuitable));
});

test('default pool expands without changing saved settings or custom source selections',async()=>{
 const store=new Memory(),newIds=['science-explores','science-news','mongabay'];
 const legacy=['bbc-world','bbc-tech','guardian-life','guardian-tech','guardian-world','guardian-culture','guardian-discovery','smithsonian','global-voices'];
 const saved={version:1,settings:{...structuredClone(defaultNewsSettings),sourceIds:legacy}};
 store.rows.set(newsSettingsKey,saved);
 const upgraded=await getNewsSettings(store);assert.ok(newIds.every(id=>upgraded.sourceIds.includes(id)));
 assert.deepEqual(await store.get(newsSettingsKey),saved);
 store.rows.set(newsSettingsKey,{...saved,settings:{...saved.settings,sourceIds:legacy.slice(0,2)}});
 assert.deepEqual((await getNewsSettings(store)).sourceIds,legacy.slice(0,2));
});

test('headline research preserves business and Taiwan leads instead of filling every slot with recent curiosities',()=>{
 const ordinary=candidates(80),old=new Date(Date.now()-3*86400000).toISOString();
 const leads:NewsCandidate[]=[{...ordinary[0],id:'lead-nvidia',url:'https://www.bbc.com/news/nvidia-transition',title:'Major chip company confirms CEO transition',category:'business',publishedAt:old,headline:{desk:'business',rank:0}},
 {...ordinary[1],id:'lead-buffett',url:'https://www.bbc.com/news/buffett',title:'Global investor dies peacefully, company confirms',category:'business',publishedAt:old,headline:{desk:'business',rank:1}},
 {...ordinary[2],id:'lead-taiwan',url:'https://focustaiwan.tw/politics/election',title:'Taiwan holds local elections',publisher:'Focus Taiwan',sourceId:'focus-taiwan',category:'world',publishedAt:old,headline:{desk:'taiwan',rank:0}}];
 const pool=researchCandidates([...ordinary,...leads],48);
 assert.equal(pool.length,48);assert.ok(leads.every(lead=>pool.some(c=>c.id===lead.id)));
 const mixed=balancePublishers(ordinary.map((c,i)=>({...c,publisher:'One publisher',category:i<60?'world':'culture'})),10);
 assert.ok(mixed.filter(c=>c.category==='culture').length>=4);
});

test('official Taiwan RSS original links retain approved domains and headline metadata',()=>{
 const source=newsSources.find(s=>s.id==='focus-taiwan')!,at=new Date();
 const item=(original:string)=>`<item><title>Taiwan culture report</title><link>https://feeds.feedburner.com/~r/rsscna/engnews/tracking</link><feedburner:origLink>${original}</feedburner:origLink><pubDate>${at.toUTCString()}</pubDate><description>A reported cultural exchange.</description></item>`;
 const items=parseNewsFeed('<rss><channel>'+item('https://focustaiwan.tw/culture/202612050013')+item('https://evil.example/private')+'</channel></rss>',source,at);
 assert.equal(items.length,1);assert.equal(items[0].category,'culture');
 assert.deepEqual(items[0].headline,{desk:'taiwan',rank:0});assert.equal(new URL(items[0].url).hostname,'focustaiwan.tw');
});

test('a paid legacy 21-ID preselection is recovered without paying to preselect again',async()=>{
 const store=new Memory(),items=candidates(30).map(c=>({...c,id:createHash('sha256').update(c.url).digest('hex')})),id=randomUUID();
 const failed:NewsRound={version:1,id,issueDate:date(),createdAt:new Date().toISOString(),settings:structuredClone(defaultNewsSettings),status:'failed',candidates:[],recommendedIds:[],failures:[],usage:{calls:1,inputTokens:10,outputTokens:10},inputCandidates:items,invalidReplies:[{task:'select',model:'fixture',attempt:0,validation:[],content:JSON.stringify({candidateIds:items.slice(0,21).map(c=>c.id)})}]};
 store.rows.set(newsRoundKey(id),failed);const model=provider(items);
 const recovered=await refreshNewsRound(store,date(),randomUUID(),{provider:model.p,collect:async()=>({candidates:[],failures:[]}),read,preview:true,resumeRoundId:id});
 assert.equal(recovered.status,'ready');assert.equal(recovered.preselectedIds?.length,20);assert.equal(model.calls(),8);
 assert.deepEqual(await store.get(newsRoundKey(id)),failed);
});

test('prefilter formatting cannot stop publication research or bypass body evidence checks',async()=>{
 const items=candidates(30),store=new Memory(),base=provider(items);let reads=0;
 const badPrefilter:TextModelProvider={async generateStructured(r){if(r.system.includes('Preselect up to'))throw Error('MODEL_SCHEMA_INVALID');return base.p.generateStructured(r);}};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:badPrefilter,collect:async()=>({candidates:items,failures:[]}),read:async c=>{reads++;return read(c);},preview:true});
 assert.equal(round.status,'ready');assert.equal(reads,20);assert.equal(base.calls(),8);
 assert.ok(round.failures.some(f=>f.code==='NEWS_PREFILTER_FALLBACK'));
 assert.ok(round.warnings?.some(w=>w.includes('初篩回覆格式未通過')));
 assert.ok(round.candidates.every(c=>items.some(i=>i.id===c.id)&&c.angle?.evidenceQuote));
});

test('event attention counts distinct media rather than feeds and combines impact, lead placement and freshness',()=>{
 const items=candidates(6),now=Date.now();
 const repeated=items.slice(0,5).map(c=>({...c,publisher:'BBC'}));
 assert.equal(attentionFor(repeated,4,now).publisherCount,1);
 const freshAt=new Date(now-3600000).toISOString();
 const multi=[{...items[0],publisher:'BBC',publishedAt:freshAt,headline:{desk:'world' as const,rank:0}},{...items[1],publisher:'The Guardian',publishedAt:freshAt},{...items[2],publisher:'Focus Taiwan',publishedAt:freshAt}];
 const hot=attentionFor(multi,4,now),one=attentionFor([items[0]],4,now);
 assert.equal(hot.publisherCount,3);assert.ok(hot.score>one.score);
 assert.equal(attentionFor([{...items[0],publisher:'Science News'},{...items[1],publisher:'Science News Explores'}],3,now).publisherCount,1);
 const old=multi.map(c=>({...c,publishedAt:new Date(now-3*86400000).toISOString()}));
 assert.ok(hot.score>attentionFor(old,4,now).score);
 assert.equal(hot.eventKey,attentionFor([...multi].reverse(),4,now).eventKey);
});

test('a short evidence passage must support explicit hook numbers, including normalized thousands and fullwidth digits',()=>{
 assert.equal(hookNumbersSupported('研究分析 7,000 顆天體','the 7,000 real objects they analysed'),true);
 assert.equal(hookNumbersSupported('氣溫達３２度','The temperature reached 32 degrees.'),true);
 assert.equal(hookNumbersSupported('模型解出 50 題中的 49 題','The model corrected some subtle human errors.'),false);
 assert.equal(hookNumbersSupported('科學家研究感測器','The sensor collected 105 samples.'),true);
 assert.equal(hookNumbersSupported('機器人仍需四到五年','Astra was a turning point.'),false);
 assert.equal(hookNumbersSupported('機器人仍需四到五年','It will take four to five years.'),true);
 assert.equal(hookNumbersSupported('地下近十呎','The roughly 5-foot-8 sculpture was found.'),false);
 assert.equal(hookNumbersSupported('十萬人參與','There were 100,000 participants.'),true);
});

test('only independently confirmed cross-media clusters affect attention and distinct-event selection',async()=>{
 const items=candidates(30),store=new Memory(),base=provider(items);let clusterChecks=0;
 const model:TextModelProvider={async generateStructured(r){
  if(r.system.includes('Preselect up to'))return {data:r.schema.parse({candidateIds:Array.from({length:20},(_,i)=>'C'+(i+1)),headlineGroups:[{candidateIds:['C1','C2'],importance:5},{candidateIds:['C5','C9','C13'],importance:5}]}),usage:{input_tokens:1,output_tokens:1}};
  if(r.system.startsWith('Verify proposed cross-media')){clusterChecks++;const data=r.data as {groups:{id:string}[]};assert.equal(data.groups.length,1,'same-publisher grouping is discarded before the critic');return {data:r.schema.parse({checks:[{id:'G1',sameEvent:false}]}),usage:{input_tokens:1,output_tokens:1}};}
  return base.p.generateStructured(r);
 }};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:model,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 assert.equal(clusterChecks,1);assert.deepEqual(round.attentionEvents,[]);assert.equal(round.candidates.length,10);
 assert.ok(round.candidates.every(c=>!c.attention));
});

test('current-news slot favours verified broad attention over a higher raw curiosity score',()=>{
 const items=candidates(8).map((c,i)=>({...c,score:100-i,angle:{...assessment(c,i),roles:(i===0||i===4?['current']:i%2?['discovery']:['life']) as ('current'|'discovery'|'life')[],readAt:'now',contentHash:'hash'}}));
 items[0].score=60;
 const major={...items[0],attention:attentionFor([{...items[0],publisher:'BBC',headline:{desk:'world',rank:0}},{...items[4],publisher:'The Guardian'}],5)};
 assert.equal(selectStoryMix([major,...items.slice(1)],date())[0].id,major.id);
});

test('a confirmed prominent event remains in the reading pool even when the initial model omits it',async()=>{
 const items=candidates(30),store=new Memory(),base=provider(items);
 const model:TextModelProvider={async generateStructured(r){
  if(r.system.includes('Preselect up to'))return {data:r.schema.parse({candidateIds:Array.from({length:20},(_,i)=>'C'+(i+1)),headlineGroups:[{candidateIds:['C29','C30'],importance:5}]}),usage:{input_tokens:1,output_tokens:1}};
  if(r.system.startsWith('Verify proposed cross-media'))return {data:r.schema.parse({checks:[{id:'G1',sameEvent:true}]}),usage:{input_tokens:1,output_tokens:1}};
  return base.p.generateStructured(r);
 }};
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:model,collect:async()=>({candidates:items,failures:[]}),read,preview:true});
 const members=round.attentionEvents![0].candidateIds;
 assert.ok(round.preselectedIds?.some(id=>members.includes(id)));
 assert.ok(members.includes(round.recommendations![0].id));
});

test('important public news survives a low story rating and the strongest headline is fixed before diversity scoring',()=>{
 const items=candidates(7);
 for(const [i,c] of items.entries()){const a=assessment(c,i);c.angle={hookZh:a.hookZh,takeawayZh:a.takeawayZh,evidenceQuote:a.evidenceQuote,roles:i<2?['current']:i===2?['discovery']:i===3?['life']:[],ratings:{surprise:4,relevance:4,importance:i===0?5:4,story:i===0?1:5},readAt:new Date().toISOString(),contentHash:'fixture'};c.category=i===2?'science':i===3?'culture':'world';c.eventKey='unique-'+i;c.score=i===0?1:100;}
 const first={...assessment(items[0],0),ratings:items[0].angle!.ratings};assert.equal(hasStoryValue(first),true);
 items[0].attention=attentionFor([items[0],{...items[0],id:'other-report',publisher:'Other publisher'}],5);
 items[1].attention=attentionFor([items[1]],4);
 const selected=selectStoryMix(items,date());assert.equal(selected[0].id,items[0].id);assert.equal(new Set(selected.map(s=>s.id)).size,4);
});
