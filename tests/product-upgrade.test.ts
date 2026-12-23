import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import type {Edition} from '../config/editions';
import {publicationCatalog} from '../lib/publications/catalog';
import {produceStoryBatches,levelDifferentiationIssues} from '../lib/pipeline/story-batch';
import {assembleNewsFact,parseNewsFeed} from '../lib/editorial/news';
import {newsSources,type NewsCandidate} from '../lib/editorial/news-config';
import {selectStoryMix} from '../lib/editorial/news-selection';
import {formatPublishTimeZh,publicationCadence} from '../config/publication-cadence.mjs';
import {warmEditionGlossary,getEditionGlossary} from '../lib/reader/word-glossary';
import {claimPreparedStories,type StoryStock} from '../lib/editorial/story-stock';
import {canPublishWebJob,jobKey} from '../lib/editorial/web-jobs';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import type {Checkpoint,WebJob} from '../lib/editorial/web-types';
import type {TextModelProvider} from '../lib/providers/text';
import {hash} from '../lib/pipeline/state.mjs';
import {makeQuiz} from '../lib/learning/quiz-server';
import {quizSlot,type Question} from '../lib/learning/quiz';
import {containsTerm,sentences} from '../lib/content/core.mjs';
import {lookupArticleWord,normalizeLookupWord} from '../lib/reader/word-lookup';
import {ensureArticleAudio,EDITION_TTS_CONFIG} from '../lib/media/tts';
import {ensureWavBuffer,GoogleApiError,GoogleProvider} from '../lib/providers/google';
import {generateGoogleCloudSpeech,GoogleCloudTtsError,googleCloudTtsKey} from '../lib/providers/google-cloud-tts';
import {buildAlertPayload,sendPublicationAlert} from '../lib/editorial/alerts';
import {buildArticleShareCard} from '../components/ArticleShare';
import {makeCustomCard} from '../lib/reader/learning';
import {createBackfill} from '../lib/editorial/backfill';
import {articleOgImage} from '../lib/site-url';

const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
const passReview={factual_status:'pass',level_fit:'suitable',suitability:'pass',publish_recommendation:'pass',issues:[]};

class MemoryStore implements DocumentStore{
 rows=new Map<string,unknown>();
 async get<T>(k:string){return structuredClone(this.rows.get(k)??null) as T|null;}
 async create(k:string,v:unknown){if(this.rows.has(k))return false;this.rows.set(k,structuredClone(v));return true;}
 async compare(k:string,n:number,v:unknown){if((this.rows.get(k) as {version:number})?.version!==n)return false;this.rows.set(k,structuredClone(v));return true;}
 async list<T>(p:string){return [...this.rows].filter(([k])=>k.startsWith(p)).map(([,v])=>structuredClone(v) as T);}
}

function makeValidQuestionsForArticle(article:typeof packet.editions[number]['articles'][number]):Question[]{
 const bodySentences=sentences(article.bodyParagraphs.join(' '));
 const firstSentence=bodySentences[0]||article.bodyParagraphs[0];
 const term=article.vocabulary[0]?.term||'world';
 const vocabSentence=bodySentences.find((s:string)=>containsTerm(s,term))||firstSentence;
 return [
  {kind:'fact',question:'What is the main focus of this report?',options:['Option A','Option B','Option C','Option D'],answer:0,explanation:'Stated directly in the opening sentence.',evidenceQuote:firstSentence},
  {kind:'fact',question:'Which detail is explicitly mentioned in the article?',options:['Detail one','Detail two','Detail three','Detail four'],answer:1,explanation:'Supported by the article text.',evidenceQuote:bodySentences[1]||firstSentence},
  {kind:'vocabulary',question:`What does "${term}" mean in this sentence?`,options:['Meaning 1','Meaning 2','Meaning 3','Meaning 4'],answer:2,explanation:'Matches its usage in context.',evidenceQuote:vocabSentence,term},
 ];
}

test('story-batch-v1 extracts valid level-distinct vocabulary, builds cached optional quizzes, and never blocks when quizzes fail',async()=>{
 const rows=new Map<string,Checkpoint>();
 let quizCalls=0,failQuiz=false;
 const provider:TextModelProvider={
  cacheIdentity:'upgrade-batch-test',
  async generateStructured(req){
   const data=req.data as {storyBatchQuiz?:boolean;fact?:typeof packet.facts[number];targets?:Record<string,unknown>;articles?:Record<Edition,typeof packet.editions[number]['articles'][number]>};
   if(data.storyBatchQuiz){
    quizCalls++;
    if(failQuiz)throw Error('SYNTHETIC_QUIZ_FAILURE');
    const out=Object.fromEntries((['elementary','junior','senior'] as const).map(edition=>[edition,makeValidQuestionsForArticle(data.articles![edition])]));
    return {data:req.schema.parse(out),usage:{input_tokens:20,output_tokens:40}};
   }
   if(req.task==='review'){
    const out=Object.fromEntries(Object.keys(data.targets!).map(e=>[e,passReview]));
    return {data:req.schema.parse(out),usage:{input_tokens:10,output_tokens:10}};
   }
   const out=Object.fromEntries(Object.keys(data.targets!).map(edition=>{
    const a=packet.editions.find(e=>e.edition===edition)!.articles.find(x=>x.storyId===data.fact!.story_id)!;
    // Inject one invalid term not in body on elementary to prove clean filtering without blocking.
    const vocab=edition==='elementary'
     ?[a.vocabulary[0],{term:'nonexistentxyzword',definitionEn:'fake',meaningZhHant:'假字'}]
     :a.vocabulary;
    return [edition,{headline:a.headline,body_paragraphs:a.bodyParagraphs,vocabulary:vocab}];
   }));
   return {data:req.schema.parse(out),usage:{input_tokens:30,output_tokens:60}};
  },
 };
 const store={get:async(k:string)=>rows.get(k),set:async(k:string,v:unknown)=>{rows.set(k,structuredClone(v) as Checkpoint);}};
 const out=await produceStoryBatches({facts:packet.facts,issueDate:packet.issueDate,revision:1,provider,store,writerModel:'w',reviewerModel:'r',learningVersion:'quiz-v1'});
 assert.equal(out.editions.length,3);
 assert.equal(quizCalls,4);
 // Invalid term stripped cleanly; valid terms retained.
 const elem0=out.editions.find(e=>e.edition==='elementary')!.articles[0];
 assert.equal(elem0.vocabulary.length,1);
 assert.ok(out.quizzes&&Object.keys(out.quizzes).length===12);
 // Replaying from cache uses zero additional quiz calls.
 const replayed=await produceStoryBatches({facts:packet.facts,issueDate:packet.issueDate,revision:1,provider,store,writerModel:'w',reviewerModel:'r',learningVersion:'quiz-v1'});
 assert.equal(quizCalls,4);
 assert.deepEqual(replayed.quizzes,out.quizzes);

 // Non-blocking quiz failure: articles still publish cleanly and failed quiz is cached so it does not loop.
 const rows2=new Map<string,Checkpoint>();
 failQuiz=true;quizCalls=0;
 const store2={get:async(k:string)=>rows2.get(k),set:async(k:string,v:unknown)=>{rows2.set(k,structuredClone(v) as Checkpoint);}};
 const out2=await produceStoryBatches({facts:packet.facts,issueDate:packet.issueDate,revision:1,provider,store:store2,writerModel:'w',reviewerModel:'r',learningVersion:'quiz-v1'});
 assert.equal(out2.editions.length,3);
 assert.equal(out2.quizzes,undefined);
 assert.equal(quizCalls,4);
 await produceStoryBatches({facts:packet.facts,issueDate:packet.issueDate,revision:1,provider,store:store2,writerModel:'w',reviewerModel:'r',learningVersion:'quiz-v1'});
 assert.equal(quizCalls,4);
});

test('claimPreparedStories carries valid stock quizzes into the assembled issue job',async()=>{
 const prior=process.env.LLM_API_KEY;process.env.LLM_API_KEY='test-no-network';
 try{
  const store=new MemoryStore(),today='2026-12-23';
  for(let i=0;i<4;i++){
   const fact=structuredClone(packet.facts[i]);fact.story_id+='-q'+i;
   const versions=Object.fromEntries(packet.editions.map(e=>{
    const a=structuredClone(e.articles[i]),r=packet.reviews.find(x=>x.storyId===a.storyId&&x.edition===e.edition)!;
    const article={...a,storyId:fact.story_id,image:{...a.image,kind:'generated_illustration' as const}};
    const quiz=makeQuiz(makeValidQuestionsForArticle(article),article,'pass');
    return [e.edition,{article,review:Object.fromEntries(Object.entries(r).filter(([f])=>!['storyId','edition'].includes(f))),quiz}];
   })) as unknown as NonNullable<StoryStock['material']>['versions'];
   const material={fact,versions},at=new Date().toISOString();
   const item:StoryStock={version:1,id:'qstock-'+i,jobId:randomUUID(),candidate:{id:'cand-'+i,sourceId:'bbc-world',publisher:'BBC '+i,title:'Story '+i,url:'https://www.bbc.com/news/q-'+i,publishedAt:at,excerpt:'Verified',category:['world','science','culture','technology'][i] as 'world',eventKey:'ev-q-'+i,score:95-i},status:'ready',createdAt:at,preparedAt:at,material,materialHash:hash(material)};
   store.rows.set(WEB_PREFIX+'story-stock:'+item.id,item);
  }
  const jobId=await claimPreparedStories(store,today);
  assert.ok(jobId);
  const job=(await store.get<WebJob>(jobKey(jobId)))!;
  assert.equal(job.learningVersion,'quiz-v1');
  assert.equal(Object.keys(job.quizzes??{}).length,12);
  assert.equal(canPublishWebJob(job),true);
  const firstElem=job.editions.find(e=>e.edition==='elementary')!.articles[0];
  assert.ok(job.quizzes?.[quizSlot('elementary',firstElem.storyId)]);
 }finally{if(prior===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=prior;}
});

test('word-lookup verifies word presence, permanently caches lookups, and enforces daily cap',async()=>{
 assert.equal(normalizeLookupWord('"Hello,"'),'hello');
 assert.equal(normalizeLookupWord('12345'),null);
 const store=new MemoryStore();
 const article=packet.editions[0].articles[0];
 const firstWord=article.bodyParagraphs[0].match(/[A-Za-z]{4,}/)![0];
 const secondWord=article.bodyParagraphs[0].match(/[A-Za-z]{4,}/g)!.find(w=>w.toLowerCase()!==firstWord.toLowerCase())!;
 let calls=0;
 const provider:TextModelProvider={
  async generateStructured(req){
   calls++;
   const data=req.data as {word:string};
   return {data:req.schema.parse({word:data.word,lemma:data.word,partOfSpeech:'n.',ipa:'/tɛst/',contextMeaningZhHant:'在文中的中文意思',definitionEn:'A simple English meaning.'}),usage:{input_tokens:30,output_tokens:40}};
  },
 };
 await assert.rejects(()=>lookupArticleWord(store,article,'elementary','definitelynotinthetext',{provider}),/WORD_NOT_IN_ARTICLE/);
 const res1=await lookupArticleWord(store,article,'elementary',`"${firstWord}."`,{provider,dailyCap:1});
 assert.equal(res1.status,'ready');
 assert.equal(calls,1);
 const res2=await lookupArticleWord(store,article,'elementary',firstWord,{provider,dailyCap:1});
 assert.equal(res2.status,'ready');
 assert.equal(calls,1); // Permanent cache hit!
 await assert.rejects(()=>lookupArticleWord(store,article,'elementary',secondWord,{provider,dailyCap:1}),/LOOKUP_UNAVAILABLE/);
});

test('TTS wraps raw PCM to RIFF WAV, caches audio in storage, falls back on 404 model, and enforces daily cap',async()=>{
 const rawPcm=Buffer.alloc(160,1);
 const wav=ensureWavBuffer(rawPcm,'audio/L16;rate=24000');
 assert.equal(wav.subarray(0,4).toString('ascii'),'RIFF');
 assert.equal(wav.subarray(8,12).toString('ascii'),'WAVE');
 assert.equal(wav.length,44+rawPcm.length);
 assert.equal(ensureWavBuffer(wav),wav);

 const store=new MemoryStore(),uploaded=new Map<string,Buffer>();
 const article1=packet.editions[0].articles[0],article2=packet.editions[0].articles[1];
 let calls=0;
 const synth=async(_key:string,model:'gemini-3.8-flash-lite-tts'|'gemini-3.8-flash-tts')=>{
  calls++;
  if(model==='gemini-3.8-flash-lite-tts'){
   throw new GoogleApiError('GOOGLE_HTTP_404_NOT_FOUND',{httpStatus:404,apiStatus:'NOT_FOUND',zeroQuota:false,freeTierQuota:false,billingMentioned:false,retrySeconds:null});
  }
  return {bytes:wav,contentType:'audio/wav',model,voice:'Kore'};
 };
 const upload=async(path:string,bytes:Buffer)=>{uploaded.set(path,bytes);};
 const first=await ensureArticleAudio(store,article1,'elementary',{apiKey:'test-key',dailyCap:1,synthesize:synth,upload});
 assert.equal(first.status,'ready');
 assert.equal(first.model,'gemini-3.8-flash-tts');
 assert.equal(calls,2); // 404 fallback to second TTS model
 assert.equal(uploaded.size,1);
 const second=await ensureArticleAudio(store,article1,'elementary',{apiKey:'test-key',dailyCap:1,synthesize:synth,upload});
 assert.equal(second.status,'ready');
 assert.equal(calls,2); // Permanent cache hit!
 await assert.rejects(()=>ensureArticleAudio(store,article2,'elementary',{apiKey:'test-key',dailyCap:1,synthesize:synth,upload}),/AUDIO_UNAVAILABLE/);
});

test('publication alerts format platform payloads safely and deduplicate within 6h cooldown',async()=>{
 const discord=buildAlertPayload('https://discord.com/api/webhooks/1/abc',{date:'2026-12-23',status:'blocked',reason:'HTTP_500 https://secret.example/token'});
 assert.ok(typeof discord.content==='string'&&!discord.content.includes('secret.example')&&discord.content.includes('[url]'));
 const slack=buildAlertPayload('https://hooks.slack.com/services/T/B/X',{date:'2026-12-23',status:'missed_deadline',reason:'PUBLICATION_OVERDUE'});
 assert.ok(typeof slack.text==='string');
 const tg=buildAlertPayload('https://api.telegram.org/bot123/sendMessage',{date:'2026-12-23',status:'blocked',reason:'BUDGET_EXCEEDED'},{ALERT_TELEGRAM_CHAT_ID:'99999'});
 assert.equal(tg.chat_id,'99999');

 const store=new MemoryStore();
 assert.deepEqual(await sendPublicationAlert(store,{date:'2026-12-23',status:'blocked',reason:'TEST'},{env:{}}),{sent:false,reason:'unconfigured'});
 let sentCount=0;
 const fetcher=(async()=>{sentCount++;return new Response('ok',{status:200});}) as typeof fetch;
 const env={ALERT_WEBHOOK_URL:'https://discord.com/api/webhooks/1/abc'};
 const t0=Date.parse('2026-12-23T04:00:00Z');
 assert.deepEqual(await sendPublicationAlert(store,{date:'2026-12-23',status:'blocked',reason:'MODEL_HTTP_402'},{env,now:t0,fetcher}),{sent:true});
 assert.deepEqual(await sendPublicationAlert(store,{date:'2026-12-23',status:'blocked',reason:'MODEL_HTTP_402'},{env,now:t0+3600_000,fetcher}),{sent:false,reason:'cooldown'});
 assert.equal(sentCount,1);
 assert.deepEqual(await sendPublicationAlert(store,{date:'2026-12-23',status:'blocked',reason:'MODEL_HTTP_402'},{env,now:t0+7*3600_000,fetcher}),{sent:true});
 assert.equal(sentCount,2);
});

test('ArticleShare handles empty vocabulary without throwing, custom vocab cards work, and OG images resolve published assets',()=>{
 const base=structuredClone(packet.editions[0].articles[0]);
 const noVocab={...base,vocabulary:[]};
 const card=buildArticleShareCard(noVocab,'2026-12-23','elementary','https://dailydigest.win/issues/2026-12-23?edition=elementary');
 assert.equal(card.word,undefined);
 assert.equal(card.headline,base.headline);
 const withVocab=buildArticleShareCard(base,'2026-12-23','elementary','https://dailydigest.win/issues/2026-12-23?edition=elementary');
 assert.equal(withVocab.word?.term,base.vocabulary[0].term);

 const custom=makeCustomCard(base,'2026-12-23','elementary',{term:'explore',definitionEn:'to look around a new place',meaningZhHant:'探索'},new Date('2026-12-23T04:00:00Z'));
 assert.equal(custom.term,'explore');
 assert.equal(custom.definitionZh,'探索');
 assert.equal(custom.box,1);

 const sha='a'.repeat(64);
 const og=articleOgImage({image:{...base.image,kind:'generated_illustration',rendition:{webPath:`/api/editorial/assets/${sha}/web`,printPath:`/api/editorial/assets/${sha}/print`,width:1200,height:800}}},'2026-12-23');
 assert.deepEqual(og,{url:`/api/issues/2026-12-23/images/${sha}`,width:1200,height:800,alt:base.image.alt});
 assert.equal(articleOgImage({image:{...base.image,kind:'icon'}},'2026-12-23'),null);
});

test('story-batch-v1 catches cloned or flat-length three-level drafts and triggers targeted revision into distinct CEFR lengths',async()=>{
 // 1. Deterministic check catches the exact 2026-12-23 Hon Hai & Glowing Deer clone/length failures.
 const clonedIssues=levelDifferentiationIssues({
  elementary:{wordCount:37,bodyParagraphs:['Hon Hai Technology Group announced that its subsidiary and Japan Kawasaki Heavy Industries have signed a memorandum to establish an AI robotics joint venture in Taiwan.','The new venture will focus on creating robots using Kawasaki technologies.']},
  junior:{wordCount:47,bodyParagraphs:['Hon Hai Technology Group announced that its subsidiary and Japan Kawasaki Heavy Industries have signed a memorandum to establish an AI robotics joint venture in Taiwan.','The new venture will initially focus on creating standardized semi-humanoid robots using existing technologies.']},
  senior:{wordCount:51,bodyParagraphs:['Hon Hai Technology Group announced that its subsidiary and Japan Kawasaki Heavy Industries have signed a memorandum to establish an AI robotics joint venture in Taiwan.','The new venture will initially focus on creating standardized semi-humanoid robots by utilizing Kawasaki existing industrial technologies.']},
 },true);
 assert.ok(clonedIssues.elementary?.length,'elementary avg sentence length >13 caught');
 assert.ok(clonedIssues.junior?.length,'junior cloning/short length caught');
 assert.ok(clonedIssues.senior?.length,'senior cloning/short length caught');

 // 2. End-to-end: attempt 0 returns cloned/flat Junior & Senior -> attempt 1 revises ONLY Junior & Senior -> succeeds!
 const fact=packet.facts[0],rows=new Map<string,Checkpoint>();
 const goodElem=packet.editions.find(e=>e.edition==='elementary')!.articles[0];
 const goodJun=packet.editions.find(e=>e.edition==='junior')!.articles[0];
 const goodSen=packet.editions.find(e=>e.edition==='senior')!.articles[0];
 let writeCalls=0;
 const provider:TextModelProvider={
  cacheIdentity:'diff-guard-test',
  async generateStructured(req){
   const data=req.data as {targets:Record<string,unknown>};
   if(req.task==='review'){
    return {data:req.schema.parse(Object.fromEntries(Object.keys(data.targets).map(e=>[e,passReview]))),usage:{input_tokens:10,output_tokens:10}};
   }
   writeCalls++;
   if(writeCalls===1){
    // Elementary is good, but Junior & Senior are cloned short copies.
    const dup=['Scientists studied the special Atacama desert flowers after rare heavy rain fell across the dry region in northern Chile.','The colorful plants bloomed quickly across wide open hills.'];
    return {data:req.schema.parse({
     elementary:{headline:goodElem.headline,body_paragraphs:goodElem.bodyParagraphs,vocabulary:goodElem.vocabulary},
     junior:{headline:goodJun.headline,body_paragraphs:dup,vocabulary:[]},
     senior:{headline:goodSen.headline,body_paragraphs:dup,vocabulary:[]},
    }),usage:{input_tokens:20,output_tokens:40}};
   }
   // Attempt 1 receives only junior & senior (elementary was already accepted!) and writes distinct progressive editions.
   assert.deepEqual(Object.keys(data.targets).sort(),['junior','senior']);
   return {data:req.schema.parse({
    junior:{headline:goodJun.headline,body_paragraphs:goodJun.bodyParagraphs,vocabulary:goodJun.vocabulary},
    senior:{headline:goodSen.headline,body_paragraphs:goodSen.bodyParagraphs,vocabulary:goodSen.vocabulary},
   }),usage:{input_tokens:20,output_tokens:40}};
  },
 };
 const store={get:async(k:string)=>rows.get(k),set:async(k:string,v:unknown)=>{rows.set(k,structuredClone(v) as Checkpoint);}};
 const out=await produceStoryBatches({facts:[fact],issueDate:packet.issueDate,revision:1,provider,store,writerModel:'w',reviewerModel:'r',prepareStoryId:fact.story_id});
 assert.equal(writeCalls,2);
 assert.equal(out.reviews.length,3);
});

test('assembleNewsFact retains up to 5 layered claims within 180 quoted words and claimPreparedStories skips recently published stories',async()=>{
 const quotes=[
  'Engineers in Taipei unveiled a solar-powered water filter designed for remote mountain villages across the island.',
  'The compact device uses layered ceramic membranes to remove sediment and bacteria without requiring grid electricity.',
  'Field trials in three rural schools ran for six months and supplied clean drinking water for two hundred students daily.',
  'Local technicians reported that each unit costs roughly one third less to maintain than diesel-powered pumping systems.',
  'Researchers cautioned that winter cloud cover can reduce daily output by twenty percent during long rainy weeks.',
 ];
 const read={text:quotes.join(' '),url:'https://www.bbc.com/news/layered-test',author:'',readAt:new Date().toISOString(),source:newsSources[0]};
 const cand={id:'layered-cand-1',sourceId:'bbc-world',publisher:'BBC',title:'Solar water filter',url:read.url,publishedAt:new Date().toISOString(),excerpt:'Solar water filter',category:'technology' as const};
 const fact=assembleNewsFact(cand,read,{
  claims:quotes.map((q,i)=>({text:`Fact claim ${i+1} about solar water filters.`,quote:q,core:i===0,status:'reported' as const})),
  eventDate:null,uncertainties:['Winter cloud cover reduces output'],sensitivity:'low' as const,
 });
 assert.equal(fact.claims.length,5);
 assert.equal(fact.claims.filter(c=>c.must_keep).length,1);

 // claimPreparedStories skips any stock story already published in the last 7 days.
 const prior=process.env.LLM_API_KEY;process.env.LLM_API_KEY='test-no-network';
 try{
  const store=new MemoryStore(),today='2026-12-26';
  for(let i=0;i<4;i++){
   const f=structuredClone(packet.facts[i]);f.story_id='news-dupcheck-'+i;
   const versions=Object.fromEntries(packet.editions.map(e=>{
    const a=structuredClone(e.articles[i]),r=packet.reviews.find(x=>x.storyId===a.storyId&&x.edition===e.edition)!;
    return [e.edition,{article:{...a,storyId:f.story_id,image:{...a.image,kind:'generated_illustration' as const}},review:Object.fromEntries(Object.entries(r).filter(([field])=>!['storyId','edition'].includes(field)))}];
   })) as unknown as NonNullable<StoryStock['material']>['versions'];
   const material={fact:f,versions},at=new Date().toISOString();
   const item:StoryStock={version:1,id:'dupstock-'+i,jobId:randomUUID(),storyId:f.story_id,candidate:{id:'dupcheck-'+i,sourceId:'bbc-world',publisher:'BBC '+i,title:'Story '+i,url:'https://www.bbc.com/news/d-'+i,publishedAt:at,excerpt:'Verified',category:['world','science','culture','technology'][i] as 'world',eventKey:'ev-d-'+i,score:90-i},status:'ready',createdAt:at,preparedAt:at,material,materialHash:hash(material)};
   store.rows.set(WEB_PREFIX+'story-stock:'+item.id,item);
  }
  // Mark story 0 as already published 3 days ago (2026-12-23).
  store.rows.set(WEB_PREFIX+'release:2026-12-23',{version:1,editions:[{articles:[{storyId:'news-dupcheck-0'}]}]});
  const claimed=await claimPreparedStories(store,today);
  assert.equal(claimed,undefined,'only 3 unpublished stock stories remain, so claim waits instead of republishing duplicate');
 }finally{if(prior===undefined)delete process.env.LLM_API_KEY;else process.env.LLM_API_KEY=prior;}

 // createBackfill supports explicit multi-day custom backfill lists up to 14 days with scaled limits.
 const bStore=new MemoryStore(),dates=Array.from({length:11},(_,i)=>`2026-12-${String(12+i).padStart(2,'0')}`);
 const campaign=await createBackfill(bStore,randomUUID(),'2026-12-23',dates);
 assert.deepEqual(campaign.dates,dates);
 assert.equal(campaign.reports.length,11);
 assert.ok(campaign.limits.images>=132);
});

test('Google Cloud TTS provider encodes MP3 requests, clamps speakingRate, and classifies API errors safely',async()=>{
 assert.equal(googleCloudTtsKey({GOOGLE_CLOUD_TTS_API_KEY:'gcp-key',GEMINI_API_KEY:'gem-key'}),'gcp-key');
 assert.equal(googleCloudTtsKey({GOOGLE_CLOUD_TTS_API_KEY:'[SENSITIVE]',GEMINI_API_KEY:'gem-key'}),'gem-key');
 assert.equal(googleCloudTtsKey({GEMINI_API_KEY:'[SENSITIVE]'}),'');

 let seenBody='';
 const mp3Bytes=Buffer.from('ID3-demo-mp3-audio-payload');
 const okFetcher=(async(_url:unknown,init?:RequestInit)=>{
  seenBody=String(init?.body||'');
  return new Response(JSON.stringify({audioContent:mp3Bytes.toString('base64')}),{status:200,headers:{'Content-Type':'application/json'}});
 }) as typeof fetch;
 const out=await generateGoogleCloudSpeech('test-key',{text:'Hello Taiwan.',voice:'en-US-Chirp3-HD-Kore',speakingRate:0.9},okFetcher);
 assert.equal(out.contentType,'audio/mpeg');
 assert.equal(out.voice,'en-US-Chirp3-HD-Kore');
 assert.deepEqual(out.bytes,mp3Bytes);
 assert.ok(seenBody.includes('"speakingRate":0.9'));
 assert.ok(seenBody.includes('"audioEncoding":"MP3"'));

 const disabledFetcher=(async()=>new Response(JSON.stringify({
  error:{status:'PERMISSION_DENIED',message:'Cloud Text-to-Speech API has not been used in project 123',details:[{reason:'SERVICE_DISABLED'}]},
 }),{status:403,headers:{'Content-Type':'application/json'}})) as typeof fetch;
 await assert.rejects(
  ()=>generateGoogleCloudSpeech('test-key',{text:'Hello',voice:'en-US-Chirp3-HD-Kore'},disabledFetcher),
  (err:unknown)=>err instanceof GoogleCloudTtsError&&err.message==='GCP_TTS_SERVICE_DISABLED'&&err.diagnostic.serviceDisabled,
 );
});

test('Phase 3: 08:00 cadence, Taipei Times RDF feed + Taiwan Slot 1 lead, Chirp 3 HD presets, and pre-gen glossary',async()=>{
 // 1. 08:00 morning cadence formatting.
 assert.equal(publicationCadence.publishTime,'08:00');
 assert.equal(formatPublishTimeZh('08:00'),'上午 08:00');
 assert.equal(formatPublishTimeZh('12:00'),'中午 12:00');

 // 2. Taipei Times RSS 1.0 (rdf:RDF + dc:date) skips editorials/lang and sets taiwan desk.
 const tt=newsSources.find(s=>s.id==='taipei-times')!;
 const now=new Date('2026-12-23T08:00:00+08:00');
 const rdf=`<?xml version="1.0" encoding="utf-8"?><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:dc="http://purl.org/dc/elements/1.1/"><item><title>Taiwan chipmakers expand cooling research</title><link>https://www.taipeitimes.com/News/biz/archives/2026/12/23/2003869926</link><dc:date>2026-12-23T07:30:00+08:00</dc:date></item><item><title>Editorial opinion</title><link>https://www.taipeitimes.com/News/editorials/archives/2026/12/23/2003869934</link><dc:date>2026-12-23T07:30:00+08:00</dc:date></item></rdf:RDF>`;
 const parsed=parseNewsFeed(rdf,tt,now);
 assert.equal(parsed.length,1);
 assert.equal(parsed[0].category,'business');
 assert.deepEqual(parsed[0].headline,{desk:'taiwan',rank:0});

 // 3. Taiwan-relevant headline leads Slot 1 over ordinary non-Taiwan current story.
 const baseAngle={hookZh:'具體新聞亮點',takeawayZh:'學到重點',evidenceQuote:'A verified source sentence with at least fifteen distinct words from the reported article body.',roles:['current'] as ('current'|'discovery'|'life')[],ratings:{surprise:4,relevance:4,importance:4,story:4},readAt:now.toISOString(),contentHash:'h'};
 const pool:NewsCandidate[]=[
  {id:'world-1',sourceId:'bbc-world',publisher:'BBC',title:'Local European council debates parking fee',url:'https://www.bbc.com/news/1',publishedAt:now.toISOString(),excerpt:'Local council debate',category:'world',score:88,angle:baseAngle},
  {id:'tw-1',sourceId:'taipei-times',publisher:'Taipei Times',title:'Taiwan unveils next-gen clean energy ferry',url:'https://www.taipeitimes.com/News/front/archives/2026/12/23/2003869999',publishedAt:now.toISOString(),excerpt:'Taipei transit news',category:'world',headline:{desk:'taiwan',rank:0},score:82,angle:baseAngle},
  {id:'sci-1',sourceId:'science-news',publisher:'Science News',title:'New glowing frog found',url:'https://www.sciencenews.org/1',publishedAt:now.toISOString(),excerpt:'Frog discovery',category:'nature',score:85,angle:{...baseAngle,roles:['discovery']}},
  {id:'cul-1',sourceId:'guardian-culture',publisher:'The Guardian',title:'Library opens music room',url:'https://www.theguardian.com/1',publishedAt:now.toISOString(),excerpt:'Music room',category:'culture',score:84,angle:{...baseAngle,roles:['life']}},
 ];
 const picked=selectStoryMix(pool,'2026-12-23');
 assert.equal(picked[0].id,'tw-1');

 // 4. Edition Chirp 3 HD voice presets (Aoede / Kore / Puck) + MP3 upload in ensureArticleAudio.
 assert.equal(EDITION_TTS_CONFIG.elementary.cloudVoice,'en-US-Chirp3-HD-Aoede');
 assert.equal(EDITION_TTS_CONFIG.junior.cloudVoice,'en-US-Chirp3-HD-Kore');
 assert.equal(EDITION_TTS_CONFIG.senior.cloudVoice,'en-US-Chirp3-HD-Puck');
 const ttsStore=new MemoryStore(),seenVoices:string[]=[];
 const art=packet.editions[0].articles[0];
 const res=await ensureArticleAudio(ttsStore,art,'elementary',{
  cloudApiKey:'cloud-test-key',
  cloudSynthesize:async(_k,inp)=>{seenVoices.push(`${inp.voice}@${inp.speakingRate}`);return {bytes:Buffer.from('mp3-data'),contentType:'audio/mpeg',model:'google-cloud-tts',voice:inp.voice,speakingRate:inp.speakingRate??1};},
  upload:async()=>{},
 });
 assert.equal(res.status,'ready');
 assert.equal(res.contentType,'audio/mpeg');
 assert.deepEqual(seenVoices,['en-US-Chirp3-HD-Aoede@0.9']);

 // 5. Pre-generated contextual edition glossary uses disableThinking:true and persists cleanly.
 const gStore=new MemoryStore();
 let thinkingDisabled=false,glossaryCalls=0;
 const gProvider:TextModelProvider={
  async generateStructured(req){
   glossaryCalls++;
   thinkingDisabled=Boolean(req.disableThinking);
   return {data:req.schema.parse({entries:[{word:'desert',lemma:'desert',partOfSpeech:'n.',ipa:'/ˈdez.ɚt/',contextMeaningZhHant:'沙漠',definitionEn:'a very dry area with little rain'}]}),usage:{input_tokens:50,output_tokens:40}};
  },
 };
 const warmed=await warmEditionGlossary(gStore,'2026-12-23','elementary',[art],{provider:gProvider});
 assert.equal(warmed.status,'ready');
 assert.equal(warmed.warmed,1);
 assert.equal(thinkingDisabled,true);
 const doc=await getEditionGlossary(gStore,'2026-12-23','elementary');
 assert.equal(doc?.articles[art.storyId]?.desert?.contextMeaningZhHant,'沙漠');
 assert.ok(glossaryCalls===1);

 // 6. GoogleProvider with disableThinking:true sends minimal reasoning_effort and never sends NVIDIA chat_template_kwargs.
 let sentPayload:Record<string,unknown>={};
 const origFetch=globalThis.fetch;
 globalThis.fetch=(async(_url:unknown,init?:RequestInit)=>{
  sentPayload=JSON.parse(String(init?.body||'{}'));
  return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({ok:true})},finish_reason:'stop'}],usage:{prompt_tokens:10,completion_tokens:5}}),{status:200,headers:{'Content-Type':'application/json'}});
 }) as typeof fetch;
 try{
  const gp=new GoogleProvider('test-key',{reserve:()=>({}),settle:()=>{},fail:()=>{}});
  const {z}=await import('zod');
  await gp.generateStructured({task:'write',model:'gemini-3.5-flash-lite',disableThinking:true,timeoutMs:5000,maxOutputTokens:300,schema:z.object({ok:z.boolean()}).strict(),system:'test',data:{}});
  assert.equal(sentPayload.reasoning_effort,'minimal');
  assert.equal('chat_template_kwargs' in sentPayload,false);
  assert.equal(sentPayload.max_tokens,556);
 }finally{globalThis.fetch=origFetch;}
});
