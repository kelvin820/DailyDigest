// Explicit, bounded NVIDIA-only development probe. No database writes, images,
// publication, fallback, or retries. Maximum two actual model requests.
import {publicationCatalog} from '../lib/publications/catalog';
import {NvidiaProvider,type TextModelProvider} from '../lib/providers/text';
import {Budget,hash} from '../lib/pipeline/state.mjs';
import {produceStoryBatches} from '../lib/pipeline/story-batch';
if(process.env.DD_STOCK_PROBE!=='1'||process.env.VERCEL_ENV!=='production')throw Error('EXPLICIT_BATCH_PROBE_REQUIRED');
const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!,fact=packet.facts[0];
const budget=new Budget({maxCalls:2,maxTokens:30000,usd:0.1,inputRate:0,outputRate:0});
const live=new NvidiaProvider(process.env.LLM_API_KEY?.trim()??'',budget,undefined,{maxFormatRepairs:0,responseFormat:'json_schema'});
const totals={responses:0,inputTokens:0,outputTokens:0};
const provider:TextModelProvider={cacheIdentity:live.cacheIdentity,async generateStructured(input){const result=await live.generateStructured(input);totals.responses++;totals.inputTokens+=result.usage.input_tokens;totals.outputTokens+=result.usage.output_tokens;console.log('STORY_BATCH_PROBE_RESPONSE '+JSON.stringify({task:input.task,...totals,...(input.task==='review'?{reviews:Object.fromEntries(Object.entries(result.data as Record<string,{factual_status:string;issues:{reason:string}[]}>).map(([edition,review])=>[edition,{status:review.factual_status,reasons:review.issues.map(i=>i.reason.slice(0,160)).slice(0,2)}]))}:{})}));return result;}};
const rows=new Map<string,unknown>(),model='nvidia/nemotron-3-ultra-550b-a55b',start=Date.now();
const result=await produceStoryBatches({facts:[fact],prepareStoryId:fact.story_id,issueDate:packet.issueDate,revision:1,writerModel:model,reviewerModel:model,provider,store:{get:async key=>rows.get(key),set:async(key,value)=>{rows.set(key,structuredClone(value));}}});
const accepted=[...rows].filter(([key])=>key.includes(':accepted:')).map(([,v])=>v as {output:unknown;outputHash:string});
if(result.reviews.length!==3||accepted.length!==3||accepted.some(v=>hash(v.output)!==v.outputHash))throw Error('BATCH_PROBE_FAILED');
console.log('STORY_BATCH_PROBE '+JSON.stringify({provider:'nvidia',maximumRequests:2,...totals,threeEditionsAccepted:true,ms:Date.now()-start,quizzesGenerated:false,pdfsGenerated:false}));
