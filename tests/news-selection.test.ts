import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID,createHash} from 'node:crypto';
import {balancePublishers,selectStoryMix,assessmentSchemaFor,assessmentPolicy,evidencePassages,type StoryAssessment} from '../lib/editorial/news-selection';
import {refreshNewsRound,selectNews,replaceNewsStory,extractNewsFact,type NewsArticle} from '../lib/editorial/news';
import {defaultNewsSettings,newsSources,newsPlanKey,newsRoundKey,type NewsCandidate,type NewsPlan,type NewsRound} from '../lib/editorial/news-config';
import {prepareScheduledJob} from '../lib/editorial/news-schedule';
import type {DocumentStore} from '../lib/editorial/web-store';
import type {TextModelProvider} from '../lib/providers/text';
import type {WebJob} from '../lib/editorial/web-types';
import {jobKey} from '../lib/editorial/web-jobs';
class Memory implements DocumentStore{
 rows=new Map<string,unknown>();
 async get<T>(k:string){return structuredClone(this.rows.get(k)??null) as T|null;}
 async create<T extends {version:number}>(k:string,v:T){if(this.rows.has(k))return false;this.rows.set(k,structuredClone(v));return true;}
 async compare<T extends {version:number}>(k:string,n:number,v:T){if((this.rows.get(k) as T)?.version!==n)return false;this.rows.set(k,structuredClone(v));return true;}
 async list<T>(p:string){return [...this.rows].filter(([k])=>k.startsWith(p)).map(([,v])=>structuredClone(v) as T);}
}
const date=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const quote='Researchers observed animals using simple tools to open food containers during several weeks of careful field observations.';
const candidates=(n=12):NewsCandidate[]=>Array.from({length:n},(_,i)=>({id:'c'+String(i).padStart(40,'0'),sourceId:newsSources[i%4].id,publisher:['BBC','The Guardian','Smithsonian Magazine','Global Voices'][i%4],url:'https://www.bbc.com/news/test-'+i,title:'Source headline '+i,excerpt:'A short RSS summary only.',publishedAt:new Date(Date.now()-3600000).toISOString(),category:['world','science','culture','technology'][i%4] as NewsCandidate['category']}));
const assessment=(c:NewsCandidate,i:number):StoryAssessment=>({id:c.id,titleZh:'具體的故事 '+i,summaryZh:'研究員觀察動物使用工具。',hookZh:'動物會使用簡單工具打開食物容器。',takeawayZh:'認識動物使用工具的行為。',evidenceQuote:quote,category:c.category,eventKey:'event-'+c.id,roles:[['current','discovery','life'][i%3] as 'current'],ratings:{surprise:4,relevance:4,importance:4,story:4},suitable:true});
const read=async(c:NewsCandidate):Promise<NewsArticle>=>({text:quote+'\nA second source paragraph with further details.',url:c.url,source:newsSources[0],readAt:new Date().toISOString()});
function provider(items:NewsCandidate[],map=(s:StoryAssessment)=>s){
 let calls=0;const requests:unknown[]=[];
 const p:TextModelProvider={async generateStructured(r){calls++;requests.push(r.data);const data=r.data as {candidates:{id:string}[]};
  const output=r.system.includes('Preselect up to')?{candidateIds:data.candidates.slice(0,20).map(c=>c.id)}:{stories:data.candidates.map(c=>{const {evidenceQuote,...s}=map(assessment(items.find(x=>x.id===c.id)!,items.findIndex(x=>x.id===c.id)));return {...s,evidenceIndex:evidenceQuote===quote?0:999};})};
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
 assert.equal(reads,20);assert.ok(peak<=4);assert.equal(model.calls(),2);assert.equal(round.usage.calls,2);
 assert.ok(round.candidates.every(c=>c.angle?.evidenceQuote.startsWith(quote)));assert.equal(round.candidates.length,10);
 assert.ok((model.requests[1] as {candidates:{passages:{text:string}[]}[]}).candidates.every(c=>c.passages.some(p=>p.text.includes(quote))));
 const again=await refreshNewsRound(store,date(),randomUUID(),options);assert.equal(model.calls(),2);assert.equal(again.usage.calls,0);
 const serialized=JSON.stringify([...store.rows]);assert.equal(serialized.includes('A second source paragraph with further details.'),false,'full article bodies must not be persisted');
});
test('fabricated hooks, unsuitable material and duplicate events cannot fill the shortlist',async()=>{
 const store=new Memory(),items=candidates(12);
 const model=provider(items,s=>s.id===items[0].id?{...s,suitable:false}:s.id===items[1].id?{...s,suitable:false}:s.id===items[2].id?{...s,eventKey:'event-'+items[3].id}:s);
 const round=await refreshNewsRound(store,date(),randomUUID(),{provider:model.p,collect:async()=>({candidates:items,failures:[]}),read});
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
 assert.doesNotMatch(assessmentPolicy,/Select a four-story/);
});

test('indexed evidence keeps exact original spans and an invented index cannot become a quote',async()=>{
 const text='A researcher said "'+quote+'"\n'+quote+' '+quote;
 const passages=evidencePassages(text);assert.ok(passages.length>=2);
 assert.ok(passages.every(p=>text.includes(p.text)&&p.text.trim().split(/\s+/).length>=15&&p.text.trim().split(/\s+/).length<=25));
 const items=candidates(8),model=provider(items,s=>({...s,evidenceQuote:'A fabricated quotation must never be substituted for a missing source evidence index by the server.'}));
 await assert.rejects(()=>refreshNewsRound(new Memory(),date(),randomUUID(),{provider:model.p,collect:async()=>({candidates:items,failures:[]}),read}),/NEWS_ANGLE_EVIDENCE_MISMATCH/);
});

test('a failed selection resumes exact candidates with one assessment call and leaves publication intact',async()=>{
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
 assert.equal(model.calls(),1);assert.equal(resumed.resumedFrom,failedId);
 assert.deepEqual(resumed.preselectedIds,saved.preselectedIds);
 assert.deepEqual(await store.get(newsPlanKey(date())),livePlan);assert.deepEqual(await store.get(releaseKey),release);
 await assert.rejects(()=>refreshNewsRound(store,date(),randomUUID(),{...options,provider:model.p,resumeRoundId:failedId}),/NEWS_RESUME_UNAVAILABLE/);
});

test('legacy failed rounds never guess missing source URLs from matching headlines',async()=>{
 const store=new Memory(),items=candidates(8).map(c=>({...c,id:createHash('sha256').update(c.url).digest('hex')})),id=randomUUID();
 const old:NewsRound={version:1,id,issueDate:date(),createdAt:new Date().toISOString(),settings:structuredClone(defaultNewsSettings),status:'failed',candidates:[],recommendedIds:[],failures:[],usage:{calls:2,inputTokens:1,outputTokens:1},preselectedIds:items.map((_,i)=>'missing-'+i)};
 store.rows.set(newsRoundKey(id),old);const model=provider(items);
 const result=await refreshNewsRound(store,date(),randomUUID(),{provider:model.p,collect:async()=>({candidates:items,failures:[]}),read,preview:true,resumeRoundId:id});
 assert.equal(result.status,'ready');assert.equal(model.calls(),1);
 assert.ok(result.candidates.every(c=>items.some(item=>item.id===c.id&&item.url===c.url)));
 assert.equal(result.failures.filter(f=>f.code==='NEWS_RESUME_CANDIDATE_MISSING').length,8);
 assert.ok(result.warnings?.some(w=>w.includes('未保存來源網址')));
});
