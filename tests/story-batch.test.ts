import test from 'node:test';
import assert from 'node:assert/strict';
import {publicationCatalog} from '../lib/publications/catalog';
import {produceStoryBatches} from '../lib/pipeline/story-batch';
import {hash} from '../lib/pipeline/state.mjs';
import type {TextModelProvider} from '../lib/providers/text';
import type {Checkpoint} from '../lib/editorial/web-types';
const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
const pass={factual_status:'pass',level_fit:'suitable',suitability:'pass',publish_recommendation:'pass',issues:[]};
function harness(){
 const rows=new Map<string,Checkpoint>();let writes=0,reviews=0,denyJunior=false,yieldReview=false;
 const provider:TextModelProvider={cacheIdentity:'batch-test',async generateStructured(req){
  const data=req.data as {fact:typeof packet.facts[number];targets:Record<string,unknown>};
  if(req.task==='review'&&yieldReview)throw Error('WORKER_YIELD');
  const output=Object.fromEntries(Object.keys(data.targets).map(edition=>{
   if(req.task==='review')return [edition,denyJunior&&edition==='junior'?{...pass,factual_status:'needs_revision',issues:[{severity:'major',span:'source fact',reason:'needs correction',claim_ids:[data.fact.claims[0].claim_id],suggested_action:'Use the verified source'}]}:pass];
   const a=packet.editions.find(e=>e.edition===edition)!.articles.find(a=>a.storyId===data.fact.story_id)!;
   return [edition,{headline:a.headline,body_paragraphs:a.bodyParagraphs,used_claim_ids:data.fact.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[]}];
  }));
  if(req.task==='review')reviews++;else writes++;
  return {data:req.schema.parse(output),usage:{input_tokens:10,output_tokens:10}};
 }};
 const store={get:async(key:string)=>rows.get(key),set:async(key:string,value:unknown)=>{rows.set(key,structuredClone(value) as Checkpoint);}};
 const options={facts:packet.facts,issueDate:packet.issueDate,revision:1,provider,store,writerModel:'writer',reviewerModel:'reviewer'};
 return {rows,options,counts:()=>({writes,reviews}),deny:(value:boolean)=>{denyJunior=value;},yield:(value:boolean)=>{yieldReview=value;}};
}
test('four stories produce twelve articles in eight requests, with optional vocabulary and cache-only reassembly',async()=>{
 const h=harness(),out=await produceStoryBatches(h.options);
 assert.deepEqual(h.counts(),{writes:4,reviews:4});assert.equal(out.editions.length,3);assert.equal(out.reviews.length,12);
 assert.ok(out.editions.every(e=>e.articles.length===4&&e.articles.every(a=>a.vocabulary.length===0)));
 assert.deepEqual(await produceStoryBatches(h.options),out);assert.deepEqual(h.counts(),{writes:4,reviews:4});
 for(const value of h.rows.values())assert.equal(value.outputHash,hash(value.output));
});
test('a resumed repair preserves accepted grades and paid writes, and performs only the missing review',async()=>{
 const h=harness(),fact=packet.facts[0];h.deny(true);
 let initial=true;const original=h.options.provider.generateStructured.bind(h.options.provider);
 h.options.provider.generateStructured=async req=>{const reply=await original(req);if(req.task==='review'&&initial){initial=false;h.deny(false);h.yield(true);}return reply;};
 await assert.rejects(produceStoryBatches({...h.options,prepareStoryId:fact.story_id}),/WORKER_YIELD/);
 const kept=structuredClone(h.rows.get(fact.story_id+':elementary:accepted:0'));
 assert.deepEqual(h.counts(),{writes:2,reviews:1});h.yield(false);
 const out=await produceStoryBatches({...h.options,prepareStoryId:fact.story_id});
 assert.equal(out.reviews.length,3);assert.deepEqual(h.counts(),{writes:2,reviews:2});
 assert.deepEqual(h.rows.get(fact.story_id+':elementary:accepted:0'),kept);
 for(const value of h.rows.values())assert.equal(value.outputHash,hash(value.output));
});
