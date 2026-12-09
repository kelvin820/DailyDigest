// Explicit, bounded NVIDIA-only development probe. No database writes, images,
// publication, fallback, or retries. Maximum two actual model requests.
import {factSchema} from '../lib/schemas/editorial';
import {NvidiaProvider,type TextModelProvider} from '../lib/providers/text';
import {Budget,hash} from '../lib/pipeline/state.mjs';
import {produceStoryBatches} from '../lib/pipeline/story-batch';
if(process.env.DD_STOCK_PROBE!=='1'||process.env.VERCEL_ENV!=='production')throw Error('EXPLICIT_BATCH_PROBE_REQUIRED');
const date='2026-12-09',at=date+'T00:00:00Z';
const evidence='This is a fictional planning exercise. In the made-up town of Maple Bay, children drew ideas for a quiet public park. Their drawings include trees and seats. Town workers will look at the drawings next month. The park is not open now, and no plan has been chosen.';
const texts=['In the made-up town of Maple Bay, children drew ideas for a quiet public park.','Town workers will look at the drawings next month.','The park is not open now, and no plan has been chosen.','Their drawings include trees and seats.'];
const fact=factSchema.parse({story_id:'fixture-maple-bay',event_key:'fictional-planning-exercise',primary_category:'culture',content_kind:'knowledge',published_at:at,event_date:null,sources:[{source_id:'fixture-source',url:'https://example.com/dayday/fictional-park',publisher:'DayDay fictional test fixture',published_at:at,retrieved_at:at,read_at:at,rights_reviewed:true,independence_group:'dayday-original',evidence}],claims:texts.map((text,index)=>({claim_id:'claim-'+(index+1),text,supporting_source_ids:['fixture-source'],evidence_ref:text,status:'reported',must_keep:index<3})),uncertainties:[],sensitivity:'low',is_demo:true});
const budget=new Budget({maxCalls:2,maxTokens:30000,usd:0.1,inputRate:0,outputRate:0});
const live=new NvidiaProvider(process.env.LLM_API_KEY?.trim()??'',budget,undefined,{maxFormatRepairs:0,responseFormat:'json_schema'});
const totals={responses:0,inputTokens:0,outputTokens:0};
const provider:TextModelProvider={cacheIdentity:live.cacheIdentity,async generateStructured(input){const result=await live.generateStructured(input);totals.responses++;totals.inputTokens+=result.usage.input_tokens;totals.outputTokens+=result.usage.output_tokens;console.log('STORY_BATCH_PROBE_RESPONSE '+JSON.stringify({task:input.task,...totals,...(input.task==='review'?{reviews:Object.fromEntries(Object.entries(result.data as Record<string,{factual_status:string;issues:{reason:string}[]}>).map(([edition,review])=>[edition,{status:review.factual_status,reasons:review.issues.map(i=>i.reason.slice(0,160)).slice(0,2)}]))}:{})}));return result;}};
const rows=new Map<string,unknown>(),model='nvidia/nemotron-3-ultra-550b-a55b',start=Date.now();
const result=await produceStoryBatches({facts:[fact],prepareStoryId:fact.story_id,issueDate:date,revision:1,writerModel:model,reviewerModel:model,provider,store:{get:async key=>rows.get(key),set:async(key,value)=>{rows.set(key,structuredClone(value));}}});
const accepted=[...rows].filter(([key])=>key.includes(':accepted:')).map(([,v])=>v as {output:unknown;outputHash:string});
if(result.reviews.length!==3||accepted.length!==3||accepted.some(v=>hash(v.output)!==v.outputHash))throw Error('BATCH_PROBE_FAILED');
console.log('STORY_BATCH_PROBE '+JSON.stringify({provider:'nvidia',maximumRequests:2,...totals,threeEditionsAccepted:true,ms:Date.now()-start,quizzesGenerated:false,pdfsGenerated:false}));
