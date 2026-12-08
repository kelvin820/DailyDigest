import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {fixtureQuestions} from './helpers/quizzes.mjs';
import {quizErrors,questionsSchema,quizSlot,type Question} from '../lib/learning/quiz';
import {makeQuiz,quizHash,sourceHash,validQuiz} from '../lib/learning/quiz-server';
import {answerQuestion,parseResult,quizResultKey,quizWeek} from '../lib/learning/quiz-results';
import {articleQuality,wordListNotice} from '../lib/learning/quality';
import {publicationCatalog} from '../lib/publications/catalog';
import {importReviewPacket,saveJob,jobKey,jobFingerprint,advanceWebJob,canPublishWebJob,publishWebJob} from '../lib/editorial/web-jobs';
import {editQuiz,learningFingerprint,quizzesReady} from '../lib/editorial/learning-quizzes';
import {queuePublication} from '../lib/editorial/manual-publication';
import {publicationPlan} from '../lib/editorial/publication-plan';
import {produceEditions} from '../lib/pipeline/editorial';
import {resolveRegeneration,regenerateOneStory} from '../lib/editorial/regeneration';
import type {DocumentStore} from '../lib/editorial/web-store';
import type {WebJob} from '../lib/editorial/web-types';
import type {TextModelProvider} from '../lib/providers/text';
import {nextQuizRepair} from '../lib/editorial/quiz-repair';
import {retryTransientWebJob} from '../lib/editorial/usage-recovery';
const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
const article=packet.editions[0].articles[0],questions=fixtureQuestions(article) as Question[];
test('single-grade rewrite preserves the other eleven articles and quizzes',async()=>{
 const resolved=resolveRegeneration({version:1,base:{kind:'packet',id:packet.id,fingerprint:packet.fingerprint},storyId:article.storyId,mode:'rewrite',category:packet.facts[0].primary_category,editions:['junior'],direction:'Keep source-supported details.'},{packets:[packet],benchmarks:[],library:[]});
 for(const d of resolved.drafts)d.quiz=makeQuiz(fixtureQuestions(d.article!) as Question[],d.article!);
 const before=structuredClone(resolved.drafts),old=packet.editions.find(e=>e.edition==='junior')!.articles[0];let calls=0;
 const provider:TextModelProvider={async generateStructured(r){calls++;return {data:r.schema.parse(r.task==='review'?{factual_status:'pass',level_fit:'suitable',suitability:'pass',issues:[],publish_recommendation:'pass',quiz_status:'pass',quiz_issues:[],readership:{interest:4,information:4,readability:4,reason:'Clear source detail',suggestion:'Keep this detail'}}:{headline:'Revised source-supported headline',body_paragraphs:old.bodyParagraphs,vocabulary:old.vocabulary,used_claim_ids:resolved.fact.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[],quiz:fixtureQuestions(old)}),usage:{input_tokens:1,output_tokens:1}};}};
 const out=await regenerateOneStory(resolved,{provider,writer:'Audience edition: junior',reviewer:'Review facts.',learningVersion:'quiz-v1',measure:async(_k,_i,run)=>({reply:await run(),ms:1,calls:1})});
 assert.equal(calls,2);
 for(let i=0;i<out.length;i++){const d=out[i];if(d.edition==='junior'&&d.storyId===article.storyId){assert.equal(d.reused,false);assert.ok(validQuiz(d.quiz,d.article!));}else{assert.deepEqual(d.article,before[i].article);assert.deepEqual(d.quiz,before[i].quiz);}}
});
class Memory implements DocumentStore{
 rows=new Map<string,unknown>();async get<T>(k:string){return structuredClone(this.rows.get(k)??null) as T|null;}
 async create<T extends {version:number}>(k:string,v:T){if(this.rows.has(k))return false;this.rows.set(k,structuredClone(v));return true;}
 async compare<T extends {version:number}>(k:string,version:number,v:T){if((this.rows.get(k) as T)?.version!==version)return false;this.rows.set(k,structuredClone(v));return true;}
 async list<T>(prefix:string){return [...this.rows].filter(([k])=>k.startsWith(prefix)).map(([,v])=>structuredClone(v) as T);}
}
async function ready(){const store=new Memory(),job=await importReviewPacket(store,randomUUID(),packet.id,packet.fingerprint);job.status='needs_review';job.learningVersion='quiz-v1';job.quizzes={};
 for(const e of job.editions){for(const a of e.articles)job.quizzes[quizSlot(e.edition,a.storyId)]=makeQuiz(fixtureQuestions(a) as Question[],a);}
 job.pdfs=job.editions.flatMap(e=>(['color','ink'] as const).map(mode=>({edition:e.edition,mode,path:`web-editorial/${job.id}/${e.edition}-${mode}.pdf`,sha256:'a'.repeat(64),pages:2})));
 await saveJob(store,job);return {store,job};}

test('an invalid or missing quiz cannot block the paper, and only valid quizzes reach readers',async()=>{
 const {store,job}=await ready(),before=jobFingerprint(job),slots=Object.keys(job.quizzes!);
 job.quizzes![slots[0]].review.status='needs_review';
 delete job.quizzes![slots[1]];
 await saveJob(store,job);
 assert.equal(quizzesReady(job),false);assert.equal(canPublishWebJob(job),true);
 await queuePublication(store,job.id,before,learningFingerprint(job));
 const release=await publishWebJob(store,job.id,before,true);
 assert.equal(Object.keys(release.quizzes!).length,10);
 assert.equal(release.quizzes![slots[0]],undefined);assert.equal(release.quizzes![slots[1]],undefined);
 assert.equal(jobFingerprint((await store.get<WebJob>(jobKey(job.id)))!),before);
 assert.equal((await store.get<WebJob>(jobKey(job.id)))!.quizzes![slots[0]].review.status,'needs_review');
 job.reviews[0].factual_status='needs_revision';assert.equal(canPublishWebJob(job),false);
});

test('quiz evidence must be in the body, with exactly one selected-vocabulary question and four distinct options',()=>{
 assert.equal(quizErrors(questions,article).length,0);assert.ok(validQuiz(makeQuiz(questions,article),article));
 const invented=structuredClone(questions);invented[0].evidenceQuote='An invented event in a different city.';assert.match(quizErrors(invented,article).join(' '),/原句/);
 const missing=structuredClone(questions);missing[1].term='absent';assert.match(quizErrors(missing,article).join(' '),/生詞/);
 const duplicate=structuredClone(questions);duplicate[0].options[1]=duplicate[0].options[0];assert.equal(questionsSchema.safeParse(duplicate).success,false);
 const changed={...article,headline:'Changed source'};assert.equal(validQuiz(makeQuiz(questions,article),changed),false);
});
test('answers lock once, survive reload, retain scores and separate profiles, levels and changed question versions',()=>{
 const quiz={...makeQuiz(questions,article),quizHash:quizHash(makeQuiz(questions,article))};
 let result=answerQuestion(null,quiz,{issueDate:'2026-12-05',storyId:article.storyId,level:'elementary',index:0,choice:3});
 result=answerQuestion(result,quiz,{issueDate:'2026-12-05',storyId:article.storyId,level:'elementary',index:0,choice:0});assert.equal(result.answers[0],3);
 for(const index of [1,2])result=answerQuestion(result,quiz,{issueDate:'2026-12-05',storyId:article.storyId,level:'elementary',index,choice:questions[index].answer},new Date('2026-12-05T04:00:00Z'));
 assert.equal(result.score,2);assert.ok(result.completedAt);assert.deepEqual(parseResult(JSON.stringify(result),quiz.quizHash),result);
 assert.equal(parseResult(JSON.stringify(result),'b'.repeat(64)),null);assert.equal(parseResult('corrupt'),null);
 assert.notEqual(quizResultKey('preview','reader-1','2026-12-05','s','elementary'),quizResultKey('preview','reader-2','2026-12-05','s','elementary'));
 assert.notEqual(quizResultKey('preview','reader-1','2026-12-05','s','elementary'),quizResultKey('preview','reader-1','2026-12-05','s','junior'));
 assert.deepEqual(quizWeek([result],'2026-12-05'),{count:1,average:2});assert.deepEqual(quizWeek([result],'2026-12-07'),{count:0,average:0});
});
test('quality uses frozen reading targets and labels the reference word list honestly',()=>{
 const q=articleQuality(article,{edition:'elementary',readingRules:{min:1,max:2,avg:1,maxSentence:1}});
 assert.equal(q.outsideWords,true);assert.equal(q.outsideLongest,true);assert.ok(q.words>2);assert.match(wordListNotice,/並非官方/);
});
test('question edits preserve all paid content/PDFs, require fresh approval, and cannot change published or locked quizzes',async()=>{
 const {store,job}=await ready(),fp=jobFingerprint(job),before=structuredClone(job),slot=quizSlot('elementary',article.storyId),q=job.quizzes![slot].questions[0];
 assert.equal(canPublishWebJob(job),true);const plan=await publicationPlan(store,job.id,fp);
 let edited=await editQuiz(store,job.id,{expected:learningFingerprint(job)!,edition:'elementary',storyId:article.storyId,index:0,question:{...q,explanation:q.explanation+' Checked.'}});
 assert.equal(jobFingerprint(edited),fp);assert.deepEqual(edited.pdfs,before.pdfs);assert.deepEqual(edited.editions,before.editions);assert.deepEqual(edited.usage,before.usage);assert.equal(canPublishWebJob(edited),true);
 assert.equal((await publicationPlan(store,job.id,jobFingerprint(edited))).folder,plan.folder);
 await assert.rejects(editQuiz(store,job.id,{expected:learningFingerprint(job)!,edition:'elementary',storyId:article.storyId,approve:true}),/QUIZ_REVIEW_CHANGED/);
 edited=await editQuiz(store,job.id,{expected:learningFingerprint(edited)!,edition:'elementary',storyId:article.storyId,approve:true});assert.equal(quizzesReady(edited),true);
 await assert.rejects(queuePublication(store,job.id,fp),/QUIZ_REVIEW_CHANGED/);
 await queuePublication(store,job.id,fp,learningFingerprint(edited));
 await assert.rejects(editQuiz(store,job.id,{expected:learningFingerprint(edited)!,edition:'elementary',storyId:article.storyId,index:0,question:q}),/PUBLICATION_IN_PROGRESS/);
 await publishWebJob(store,job.id,fp,true);const published=await store.get<WebJob>(jobKey(job.id));
 await assert.rejects(editQuiz(store,job.id,{expected:learningFingerprint(published!)!,edition:'elementary',storyId:article.storyId,approve:true}),/PUBLISHED_QUIZ_IMMUTABLE/);
});
test('single-question regeneration reuses the worker budget/checkpoints and never renders PDF or rewrites a story',async()=>{
 const {store,job}=await ready(),before=structuredClone(job),id=randomUUID(),slot=quizSlot('elementary',article.storyId);let calls=0;
 const pending=await editQuiz(store,job.id,{expected:learningFingerprint(job)!,edition:'elementary',storyId:article.storyId,index:0,regenerateId:id});assert.equal(pending.quizRequest?.startAttempt,pending.version);
 const provider:TextModelProvider={async generateStructured(r){calls++;assert.equal(r.task,'revise');assert.equal((r.data as {quizRepair:boolean}).quizRepair,true);return {data:r.schema.parse({...job.quizzes![slot].questions[0],question:'Which topic does this source discuss?'}),usage:{input_tokens:40,output_tokens:40}};}};
 const completed=await advanceWebJob(store,job.id,{provider,render:async()=>{throw Error('Should not render');}});
 assert.equal(calls,1);assert.equal(completed.status,'needs_review');assert.equal(completed.quizRequest,undefined);assert.deepEqual(completed.editions,before.editions);assert.deepEqual(completed.pdfs,before.pdfs);
 assert.equal(completed.quizzes![slot].review.status,'needs_review');assert.equal(canPublishWebJob(completed),true);
 await advanceWebJob(store,job.id,{provider});assert.equal(calls,1);
});
test('automatic quiz repair resumes a paid question checkpoint, independently reviews final glossary and preserves all paper assets',async()=>{
 const {store,job}=await ready(),slot=quizSlot('elementary',article.storyId);
 job.quizzes![slot].questions.find(q=>q.kind==='vocabulary')!.term='absent';job.quizzes![slot].review.status='needs_review';await saveJob(store,job);
 const before=structuredClone(job);let writes=0,reviews=0;
 const provider:TextModelProvider={async generateStructured(r){
  const d=r.data as {article:typeof article;quizAutoRepair?:boolean;quizAutoReview?:boolean};assert.deepEqual(d.article.vocabulary,article.vocabulary);
  if(r.task==='review'){reviews++;assert.equal(d.quizAutoReview,true);return {data:r.schema.parse({status:'pass',issues:[]}),usage:{input_tokens:10,output_tokens:10}};}
  writes++;assert.equal(d.quizAutoRepair,true);return {data:r.schema.parse({questions:fixtureQuestions(article)}),usage:{input_tokens:10,output_tokens:10}};
 }};
 let current=await advanceWebJob(store,job.id,{provider,repairQuizzes:true,maxModelSteps:1,render:async()=>{throw Error('PDF must not render');}});
 assert.equal(writes,1);assert.equal(reviews,0);assert.equal(current.activeStep,null);assert.equal(current.quizRepairAttempts?.[slot],undefined);
 current=await advanceWebJob(store,job.id,{provider,repairQuizzes:true,maxModelSteps:1});
 assert.equal(writes,1);assert.equal(reviews,1);assert.equal(quizzesReady(current),true);assert.equal(current.quizzes![slot].review.by,'model');
 assert.equal(current.quizRepairAttempts?.[slot],1);assert.deepEqual(current.editions,before.editions);assert.deepEqual(current.pdfs,before.pdfs);assert.deepEqual(current.reviews,before.reviews);assert.equal(jobFingerprint(current),jobFingerprint(before));
 await advanceWebJob(store,job.id,{provider,repairQuizzes:true});assert.equal(writes+reviews,2);
});

test('automatic quiz repair retains semantic rejection and stops after two attempts without blocking the verified paper',async()=>{
 const {store,job}=await ready(),slot=quizSlot('elementary',article.storyId);job.quizzes![slot].review.status='needs_review';await saveJob(store,job);let calls=0;
 const provider:TextModelProvider={async generateStructured(r){calls++;return {data:r.schema.parse(r.task==='review'?{status:'needs_revision',issues:['答案與文章不一致']}:{questions:fixtureQuestions(article)}),usage:{input_tokens:10,output_tokens:10}};}};
 let current=await advanceWebJob(store,job.id,{provider,repairQuizzes:true,maxModelSteps:3});assert.equal(current.quizzes![slot].review.status,'needs_review');assert.equal(canPublishWebJob(current),true);
 current=await advanceWebJob(store,job.id,{provider,repairQuizzes:true,maxModelSteps:3});assert.equal(current.quizRepairAttempts?.[slot],2);assert.equal(nextQuizRepair(current),undefined);
 await advanceWebJob(store,job.id,{provider,repairQuizzes:true});assert.equal(calls,4);assert.equal(canPublishWebJob(current),true);
});

test('automatic quiz repair cannot approve editor holds, source changes or locked learning content',async()=>{
 const {store,job}=await ready(),slot=quizSlot('elementary',article.storyId);job.quizzes![slot].review={by:'editor',status:'needs_review',issues:[]};
 assert.equal(nextQuizRepair(job),undefined);job.quizzes![slot].review.by='model';job.quizzes![slot].sourceHash='0'.repeat(64);assert.equal(nextQuizRepair(job),undefined);
 job.quizzes![slot].sourceHash=sourceHash(article);job.quizLockedAt=new Date().toISOString();assert.equal(nextQuizRepair(job),undefined);
 delete job.quizLockedAt;job.quizzes![slot].review.by='editor';await saveJob(store,job);
 await advanceWebJob(store,job.id,{repairQuizzes:true,provider:{async generateStructured(){throw Error('No model call allowed');}}});
 assert.equal(canPublishWebJob((await store.get<WebJob>(jobKey(job.id)))!),true);
});

test('a real worker request switches only the interrupted NVIDIA step to configured Gemini and retains paid paper assets',async t=>{
 const keys=['LLM_API_KEY','GEMINI_API_KEY','GEMINI_FALLBACK_MODEL'] as const,old=keys.map(k=>process.env[k]);
 process.env.LLM_API_KEY='synthetic-nvidia';process.env.GEMINI_API_KEY='synthetic-google';process.env.GEMINI_FALLBACK_MODEL='gemini-3.6-flash';
 t.after(()=>keys.forEach((k,i)=>{if(old[i]===undefined)delete process.env[k];else process.env[k]=old[i];}));
 const {store,job}=await ready(),before=structuredClone(job),slot=quizSlot('elementary',article.storyId),question=job.quizzes![slot].questions[0];let nvidia=0,google=0;
 t.mock.method(globalThis,'fetch',async(url:string,init:RequestInit)=>{
  if(String(url).startsWith('https://integrate.api.nvidia.com/')){nvidia++;throw Error('Injected network failure');}
  assert.equal(url,'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions');google++;assert.equal(JSON.parse(String(init.body)).model,'gemini-3.6-flash');
  return Response.json({usage:{prompt_tokens:10,completion_tokens:10},choices:[{finish_reason:'stop',message:{content:JSON.stringify(question)}}]});
 });
 await editQuiz(store,job.id,{expected:learningFingerprint(job)!,edition:'elementary',storyId:article.storyId,index:0,regenerateId:randomUUID()});
 const failed=await advanceWebJob(store,job.id);assert.equal(failed.error,'MODEL_TIMEOUT_OR_NETWORK');assert.ok(failed.activeStep);
 const pending=await retryTransientWebJob(store,job.id);pending.waitUntil=Date.now()-1;await saveJob(store,pending);
 const result=await advanceWebJob(store,job.id,{render:async()=>{throw Error('Must preserve PDFs');}});
 assert.equal(nvidia,1);assert.equal(google,1);assert.equal(result.status,'needs_review');assert.deepEqual(result.editions,before.editions);assert.deepEqual(result.pdfs,before.pdfs);
 assert.equal(Object.values(result.modelRoutes!)[0].model,'gemini-3.6-flash');assert.equal(result.quizzes![slot].review.by,'editor');
});

test('glossary repair updates its vocabulary question in the same call and preserves the two fact questions',async()=>{
 const cache=new Map<string,unknown>();let writes=0,repairs=0,reviews=0;
 const provider:TextModelProvider={cacheIdentity:'joint-glossary-fixture',async generateStructured(r){
  const d=r.data as {fact?:typeof packet.facts[number];body?:string;glossaryRepair?:boolean;article?:typeof article;quiz?:Question[]};
  if(d.glossaryRepair){repairs++;const a=packet.editions.flatMap(e=>e.articles).find(a=>a.bodyParagraphs.join(' ')===d.body)!;return {data:r.schema.parse({vocabulary:a.vocabulary,vocabularyQuestion:fixtureQuestions(a).find(q=>q.kind==='vocabulary')}),usage:{input_tokens:10,output_tokens:10}};}
  if(r.task==='review'){reviews++;assert.equal(quizErrors(d.quiz!,d.article!).length,0);assert.deepEqual(d.quiz!.filter(q=>q.kind==='fact'),fixtureQuestions(d.article!).filter(q=>q.kind==='fact'));return {data:r.schema.parse({factual_status:'pass',level_fit:'suitable',suitability:'pass',issues:[],publish_recommendation:'pass',quiz_status:'pass',quiz_issues:[]}),usage:{input_tokens:10,output_tokens:10}};}
  writes++;const edition=r.system.match(/Audience edition: ([a-z]+)/)![1],a=packet.editions.find(e=>e.edition===edition)!.articles.find(a=>a.storyId===d.fact!.story_id)!,quiz=fixtureQuestions(a) as Question[];quiz.find(q=>q.kind==='vocabulary')!.term='absent';
  return {data:r.schema.parse({headline:a.headline,body_paragraphs:a.bodyParagraphs,vocabulary:a.vocabulary.map((v,i)=>({...v,term:'absent'+i})),used_claim_ids:d.fact!.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[],quiz}),usage:{input_tokens:10,output_tokens:10}};
 }};
 const input={facts:packet.facts,issueDate:packet.issueDate,revision:1,provider,store:{get:async(k:string)=>cache.get(k),set:async(k:string,v:unknown)=>{cache.set(k,v);}},writerModel:'fixture',reviewerModel:'fixture',learningVersion:'quiz-v1' as const};
 const result=await produceEditions(input);assert.equal(writes,12);assert.equal(repairs,12);assert.equal(reviews,12);
 for(const e of result.editions)for(const a of e.articles)assert.ok(validQuiz(result.quizzes![quizSlot(e.edition,a.storyId)],a));
 await produceEditions(input);assert.equal(writes+repairs+reviews,36);
});

test('twelve writers produce all 36 questions in existing calls; replay reuses all successful outputs',async()=>{
 let writes=0,reviews=0;const map=new Map<string,unknown>(),store={get:async(k:string)=>map.get(k),set:async(k:string,v:unknown)=>{map.set(k,v);}};
 const provider:TextModelProvider={cacheIdentity:'learning-fixture',async generateStructured(r){
  const data=r.data as {fact:typeof packet.facts[number];article?:typeof article},edition=r.system.match(/Audience edition: ([a-z]+)/)?.[1]??'elementary';
  if(r.task==='review'){reviews++;return {data:r.schema.parse({factual_status:'pass',level_fit:'suitable',suitability:'pass',issues:[],publish_recommendation:'pass',quiz_status:'pass',quiz_issues:[]}),usage:{input_tokens:10,output_tokens:10}};}
  writes++;const a=packet.editions.find(e=>e.edition===edition)!.articles.find(a=>a.storyId===data.fact.story_id)!;
  return {data:r.schema.parse({headline:a.headline,body_paragraphs:a.bodyParagraphs,vocabulary:a.vocabulary,used_claim_ids:data.fact.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[],quiz:fixtureQuestions(a)}),usage:{input_tokens:10,output_tokens:10}};
 }};
 const input={facts:packet.facts,issueDate:packet.issueDate,revision:1,provider,store,writerModel:'fixture',reviewerModel:'fixture',learningVersion:'quiz-v1' as const};
 const out=await produceEditions(input);assert.equal(Object.values(out.quizzes!).reduce((n,q)=>n+q.questions.length,0),36);assert.equal(writes,12);assert.equal(reviews,12);
 for(const e of out.editions)for(const a of e.articles){assert.ok(validQuiz(out.quizzes![quizSlot(e.edition,a.storyId)],a));assert.equal(sourceHash(a),out.quizzes![quizSlot(e.edition,a.storyId)].sourceHash);}
 await produceEditions(input);assert.equal(writes,12);assert.equal(reviews,12);
});
