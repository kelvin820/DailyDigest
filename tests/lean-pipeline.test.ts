import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import sharp from 'sharp';
import {isPublicationDate} from '../config/publication-cadence.mjs';
import {refreshNewsRound,type NewsArticle} from '../lib/editorial/news';
import {defaultNewsSettings,newsSources,newsRoundKey,type NewsCandidate,type NewsRound} from '../lib/editorial/news-config';
import {prepareScheduledJob} from '../lib/editorial/news-schedule';
import {prepareStockStory,type StoryStock} from '../lib/editorial/story-stock';
import {advanceWebJob,canPublishWebJob,jobKey} from '../lib/editorial/web-jobs';
import {generateWebImage} from '../lib/editorial/web-images';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import type {WebJob} from '../lib/editorial/web-types';
import type {TextModelProvider} from '../lib/providers/text';
import {publicationCatalog} from '../lib/publications/catalog';
import {promptExecutionHash} from '../lib/editorial/prompt-snapshot';
import {hash} from '../lib/pipeline/state.mjs';

class Memory implements DocumentStore{
 rows=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.rows.get(key)??null) as T|null;}
 async create<T extends {version:number}>(key:string,value:T){if(this.rows.has(key))return false;this.rows.set(key,structuredClone(value));return true;}
 async compare<T extends {version:number}>(key:string,version:number,value:T){if((this.rows.get(key) as T)?.version!==version)return false;this.rows.set(key,structuredClone(value));return true;}
 async list<T>(prefix:string){return [...this.rows].filter(([k])=>k.startsWith(prefix)).map(([,v])=>structuredClone(v) as T);}
}

const pubDate=()=>{let d=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());while(!isPublicationDate(d))d=new Date(Date.parse(d+'T00:00:00Z')-86400000).toISOString().slice(0,10);return d;};
const quote='Researchers observed sea otters using flat stones to open hard shells along the quiet rocky coastline during three weeks.';
const makeCandidates=(n=60):NewsCandidate[]=>Array.from({length:n},(_,i)=>({
 id:'lean'+String(i).padStart(40,'0'),
 sourceId:newsSources[i%4].id,
 publisher:['BBC','The Guardian','Smithsonian Magazine','Global Voices'][i%4],
 url:'https://www.bbc.com/news/lean-'+i,
 title:'Concrete reported news story '+i,
 excerpt:'A short verified summary of the story '+i+'. '.repeat(12),
 publishedAt:new Date(Date.parse(pubDate()+'T04:00:00Z')-3600000).toISOString(),
 category:['world','science','culture','technology'][i%4] as NewsCandidate['category'],
}));
const readArticle=async(c:NewsCandidate):Promise<NewsArticle>=>({text:quote+'\nAdditional details in the article body.',url:c.url,source:newsSources[0],readAt:new Date().toISOString()});

test('compact news selection uses only 2 model calls and enforces deterministic quote, number and suitability checks',async()=>{
 const store=new Memory(),items=makeCandidates(60);let calls=0;
 const model:TextModelProvider={async generateStructured(r){
  calls++;
  if(r.system.startsWith('Select exactly 10')){
   const data=r.data as {candidates:{id:string;url?:string;excerpt:string}[]};
   assert.equal(data.candidates.length,48);
   assert.ok(data.candidates.every(c=>!('url' in c)&&c.excerpt.length<=140));
   return {data:r.schema.parse({candidateIds:data.candidates.slice(0,10).map(c=>c.id)}),usage:{input_tokens:2000,output_tokens:200}};
  }
  const data=r.data as {candidates:{id:string;title:string}[]};
  assert.equal(data.candidates.length,10);
  return {data:r.schema.parse({stories:data.candidates.map((c,i)=>({
   id:c.id,titleZh:'精簡故事 '+i,summaryZh:'研究員觀察海獺使用工具。',
   hookZh:i===0?'海獺花了 999 天學會用石頭開殼。':'海獺用平坦石頭敲開堅硬貝殼。',
   takeawayZh:'認識動物使用工具的行為。',evidenceIndex:0,
   category:(['world','science','culture','technology'][i%4]) as NewsCandidate['category'],
   eventKey:'lean-event-'+i,roles:[(['current','discovery','life'][i%3]) as 'current'],
   ratings:{surprise:4,relevance:4,importance:4,story:4},suitable:i!==1,
  }))}),usage:{input_tokens:5000,output_tokens:1200}};
 }};
 const round=await refreshNewsRound(store,pubDate(),randomUUID(),{provider:model,collect:async()=>({candidates:items,failures:[]}),read:readArticle,preview:true,compact:true});
 assert.equal(calls,2);
 assert.equal(round.status,'ready');
 assert.equal(round.candidates.length,8,'story 0 (bad number 999) and story 1 (unsuitable) are filtered deterministically');
 assert.equal(round.recommendedIds.length,4);
 assert.ok(round.candidates.every(c=>!c.angle?.hookZh.includes('999')));
});

test('a story generates 1 shared illustration applied to all three editions (4 images per issue)',async()=>{
 const store=new Memory(),packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!,id=randomUUID(),fact=structuredClone(packet.facts[0]);
 const job:WebJob={version:1,id,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),issueDate:pubDate(),revision:1,status:'pending',kind:'generate',input:{kind:'news',issueDate:pubDate(),roundId:randomUUID(),sourceIds:['a','b','c','d'],direction:'',imageGeneration:true,autoSelect:true},facts:[fact],model:'fixture',reviewerModel:'fixture',promptHash:'',imageSnapshots:{},imageStates:{},checkpoints:{},activeStep:null,lease:null,editions:[],drafts:[],reviews:[],pdfs:[],error:null,events:[],usage:{calls:0,inputTokens:0,outputTokens:0},storyStock:{id,candidateId:'cand-0'},storyTask:{parentId:id,storyId:fact.story_id},storyPrepared:true,writingMode:'story-batch-v1'};
 const prompts={writer:await readFile('prompts/writer.v2.txt','utf8'),reviewer:await readFile('prompts/reviewer.v1.txt','utf8')};
 job.promptHash=promptExecutionHash(prompts);job.promptSnapshot=prompts;
 store.rows.set(jobKey(id),job);
 let imageCalls=0;
 const sharedImage={assetId:'a'.repeat(64),kind:'generated_illustration' as const,alt:'Shared art',caption:'概念插畫，非事件照片',credit:'DayDay · Google gemini-3.1-flash-lite-image',rendition:{webPath:'/api/editorial/assets/'+'a'.repeat(64)+'/web',printPath:'/api/editorial/assets/'+'a'.repeat(64)+'/print',width:800,height:600},focalPoint:{x:50,y:50}};
 const done=await advanceWebJob(store,id,{generateImage:async(_s,_j,audience)=>{imageCalls++;assert.equal(audience,'shared');return sharedImage;}});
 assert.equal(imageCalls,1);
 assert.equal(done.status,'needs_review');
 assert.equal(Object.values(done.imageStates!).filter(s=>s==='done').length,3);
 assert.equal(done.imageSnapshots['elementary:'+fact.story_id].assetId,'a'.repeat(64));
 assert.equal(done.imageSnapshots['junior:'+fact.story_id].assetId,'a'.repeat(64));
 assert.equal(done.imageSnapshots['senior:'+fact.story_id].assetId,'a'.repeat(64));
});

test('generateWebImage uses NVIDIA primary first and automatically falls back to Gemini Image on 403 or config error',async t=>{
 const prev={NVIDIA_IMAGE_MODEL:process.env.NVIDIA_IMAGE_MODEL,LLM_API_KEY:process.env.LLM_API_KEY,GEMINI_API_KEY:process.env.GEMINI_API_KEY,IMAGE_GEMINI_FALLBACK:process.env.IMAGE_GEMINI_FALLBACK};
 process.env.NVIDIA_IMAGE_MODEL='black-forest-labs/flux.2-klein-4b';
 process.env.LLM_API_KEY='synthetic-nvidia';
 process.env.GEMINI_API_KEY='synthetic-google';
 delete process.env.IMAGE_GEMINI_FALLBACK;
 t.after(()=>{for(const [k,v] of Object.entries(prev)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
 const store=new Memory(),packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!,fact=structuredClone(packet.facts[0]);
 const job={id:randomUUID(),issueDate:pubDate(),imageAttempts:{},imageFallbackSlots:[]} as unknown as WebJob;
 const pixels=await sharp({create:{width:320,height:240,channels:3,background:{r:120,g:180,b:210}}}).composite([{input:await sharp({create:{width:80,height:80,channels:3,background:{r:240,g:90,b:60}}}).png().toBuffer(),left:40,top:40}]).png().toBuffer();
 let nvidiaCalls=0,googleCalls=0,uploads=0;
 const image=await generateWebImage(store,job,'shared',fact,{
  nvidia:async()=>{nvidiaCalls++;throw Error('IMAGE_HTTP_403');},
  google:async(_key,model,prompt)=>{googleCalls++;return {bytes:pixels,mime:'image/png',model,prompt,usage:{inputTokens:10,outputTokens:100},requestId:undefined};},
  upload:async files=>{uploads+=files.length;},
 });
 assert.equal(nvidiaCalls,1);assert.equal(googleCalls,1);assert.equal(uploads,2);
 assert.equal(image.kind,'generated_illustration');
 assert.match(image.credit,/DayDay · Google gemini-3\.1-flash-lite-image/);
});

test('prepareStockStory resumes a text-complete failed stock job instead of rewriting, and prepareScheduledJob reuses a recent stock round',async t=>{
 const prevKey=process.env.LLM_API_KEY;process.env.LLM_API_KEY='synthetic';
 t.after(()=>{if(prevKey===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=prevKey;});
 const store=new Memory(),date=pubDate(),now=Date.now(),packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!,fact=structuredClone(packet.facts[0]);
 const jobId=randomUUID(),cand=makeCandidates(1)[0];
 const failedJob:WebJob={version:1,id:jobId,createdAt:new Date(now-3600000).toISOString(),updatedAt:new Date(now-3600000).toISOString(),issueDate:date,revision:1,status:'needs_attention',kind:'generate',input:{kind:'news',issueDate:date,roundId:randomUUID(),sourceIds:['a','b','c','d'],direction:'',imageGeneration:true,autoSelect:true},facts:[fact],model:'gemini-3.5-flash-lite',reviewerModel:'gemini-3.5-flash-lite',promptHash:'h',imageSnapshots:{},imageStates:{'elementary:x':'failed'},imageErrors:{'elementary:x':'IMAGE_PRIORITY_CONFIG'},checkpoints:{},activeStep:null,lease:null,editions:[],drafts:[],reviews:[],pdfs:[],error:'IMAGE_PRIORITY_CONFIG',events:[],usage:{calls:3,inputTokens:3000,outputTokens:700},storyStock:{id:jobId,candidateId:cand.id},storyTask:{parentId:jobId,storyId:fact.story_id},storyPrepared:true,writingMode:'story-batch-v1'};
 store.rows.set(jobKey(jobId),failedJob);
 store.rows.set(WEB_PREFIX+'story-stock:'+jobId,{version:1,id:jobId,jobId,candidate:cand,status:'failed',error:'IMAGE_PRIORITY_CONFIG',createdAt:new Date(now-3600000).toISOString()} satisfies StoryStock);
 const resumed=await prepareStockStory(store,date,now,{refresh:async()=>{throw Error('MUST_NOT_RESEARCH');}});
 assert.deepEqual(resumed,{id:jobId});
 const updatedJob=(await store.get<WebJob>(jobKey(jobId)))!;
 assert.equal(updatedJob.status,'pending');assert.equal(updatedJob.error,null);assert.equal(updatedJob.storyPrepared,true);

 // Recent stock round reuse in prepareScheduledJob:
 const roundId=randomUUID(),items=makeCandidates(6).map((c,i)=>({...c,titleZh:'故事 '+i,summaryZh:'摘要',whyZh:'亮點',eventKey:'ev-'+i,score:90-i,angle:{hookZh:'亮點',takeawayZh:'收穫',evidenceQuote:quote,roles:[(['current','discovery','life'][i%3]) as 'current'],ratings:{surprise:4,relevance:4,importance:4,story:4},readAt:new Date(now).toISOString(),contentHash:hash('body-'+i)}}));
 const stockRound:NewsRound={version:1,id:roundId,purpose:'preview',issueDate:'2026-12-22',createdAt:new Date(now-3600000).toISOString(),settings:structuredClone(defaultNewsSettings),status:'ready',candidates:items,recommendedIds:items.slice(0,4).map(c=>c.id),failures:[],usage:{calls:2,inputTokens:5000,outputTokens:1000}};
 const store2=new Memory();
 store2.rows.set(newsRoundKey(roundId),stockRound);
 store2.rows.set(WEB_PREFIX+'story-stock-control',{version:1,roundDate:'2026-12-22',roundId});
 const prepared=await prepareScheduledJob(store2,date,{refresh:async()=>{throw Error('MUST_NOT_REFRESH_WHEN_STOCK_ROUND_IS_FRESH');}});
 assert.equal(prepared.skip,false);
 if(!prepared.skip){
  const created=(await store2.get<WebJob>(jobKey(prepared.id)))!;
  assert.equal(created.usage.calls,0);assert.equal(created.intakeCandidates!.length,4);
  assert.equal(canPublishWebJob(created),false);
 }
});
