import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { NvidiaProvider, ModelRateLimitError,DEFAULT_NEMOTRON_MODEL, NVIDIA_BASE_URL } from '../lib/providers/text';
import { Budget } from '../lib/pipeline/state.mjs';
import type {InvalidStructuredReply} from '../lib/providers/text';

test('NVIDIA contract uses bounded non-streaming JSON, disables thinking, accounts format repair', async t => {
  const requests: { url: string; payload: Record<string, unknown> }[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    requests.push({ url, payload: JSON.parse(String(options.body)) });
    return new Response(JSON.stringify({ id: 'fixture-request-' + requests.length,
      choices: [{ message: { content: requests.length === 1 ? 'invalid JSON' : '{"ok":true}',
        reasoning_content: 'fixture-only-discarded' }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 20, completion_tokens: 5 } }), { headers: { 'Content-Type': 'application/json' } });
  });
  const budget = new Budget({ maxCalls: 3, inputRate: undefined, outputRate: undefined });
  const provider = new NvidiaProvider('fixture-not-a-real-key', budget);
  const result = await provider.generateStructured({ task: 'review', system: 'Synthetic JSON test', data: {},
    schema: z.object({ ok: z.boolean() }).strict(), model: DEFAULT_NEMOTRON_MODEL,
    timeoutMs: 1000, maxOutputTokens: 100 });
  assert.deepEqual(result.data, { ok: true }); assert.equal(requests.length, 2);
  assert.equal(requests[0].url, NVIDIA_BASE_URL + '/chat/completions');
  assert.equal(requests[0].payload.stream, false); assert.equal(requests[0].payload.max_tokens, 100);
  assert.deepEqual(requests[0].payload.chat_template_kwargs, { enable_thinking: false });
  assert.equal(requests[0].payload.reasoning_effort, 'none');
  assert.equal(requests[0].payload.response_format, undefined);
  assert.deepEqual(result.usage, { input_tokens: 40, output_tokens: 10 });
  assert.equal(budget.calls, 2); assert.equal(budget.ledger.length, 2);
  assert.equal(JSON.stringify(result).includes('discarded'), false);
});

test('HTTP 429 returns a durable retry delay, records the rejection, and never retries immediately',async t=>{
 let calls=0;const rejected:unknown[]=[];
 t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response('{}',{status:429,headers:{'retry-after':'120'}});});
 const provider=new NvidiaProvider('fixture-not-key',{reserve:async()=> 'ticket',settle:async()=>{throw Error('NO_GENERATION_COMPLETED');},fail:async(ticket,reason)=>{rejected.push({ticket,reason});}});
 await assert.rejects(()=>provider.generateStructured({task:'review',system:'Synthetic rate limit test',data:{},schema:z.object({ok:z.boolean()}),model:DEFAULT_NEMOTRON_MODEL,timeoutMs:1000,maxOutputTokens:100}),error=>error instanceof ModelRateLimitError&&error.retryAfterMs===120000);
 assert.equal(calls,1);assert.deepEqual(rejected,[{ticket:'ticket',reason:{httpStatus:429}}]);
});

test('sentence-per-item NVIDIA output preserves every word and original array when joining paragraphs',async t=>{
 const original=['NASA ended the science work.','The telescope studied stars.','Teams will keep its data.'];
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({choices:[{message:{content:JSON.stringify({body_paragraphs:original})},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:15}})));
 const budget=new Budget({maxCalls:1,inputRate:undefined,outputRate:undefined});
 const result=await new NvidiaProvider('fixture-not-key',budget).generateStructured({task:'write',system:'Synthetic formatting test',data:{},schema:z.object({body_paragraphs:z.array(z.string()).max(2)}).strict(),model:DEFAULT_NEMOTRON_MODEL,timeoutMs:1000,maxOutputTokens:100});
 assert.deepEqual(result.data.body_paragraphs,[original.join(' ')]);
 assert.deepEqual(result.formatTransformations,[{field:'body_paragraphs',operation:'join_with_space',originalValue:original}]);
 assert.equal(budget.calls,1);
});

test('selector preserves the invalid paid reply and finish reason without a hidden format retry',async t=>{
 const replies:InvalidStructuredReply[]=[],content='{"stories":[{"quote":""unescaped""}]}';
 let calls=0;t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:15}}));});
 const budget=new Budget({maxCalls:1,inputRate:undefined,outputRate:undefined});
 const provider=new NvidiaProvider('fixture-not-key',budget,async reply=>{replies.push(reply);},{maxFormatRepairs:0});
 await assert.rejects(()=>provider.generateStructured({task:'select',system:'Synthetic invalid output test',data:{},schema:z.object({stories:z.array(z.object({quote:z.string()}))}),model:DEFAULT_NEMOTRON_MODEL,timeoutMs:1000,maxOutputTokens:100}),/MODEL_SCHEMA_INVALID/);
 assert.equal(calls,1);assert.equal(budget.calls,1);assert.equal(replies[0].content,content);
 assert.equal(replies[0].finishReason,'stop');assert.deepEqual(replies[0].validation,{code:'invalid_json'});
});

test('selector may wrap a complete valid array, while missing or misspelled fields still fail',async t=>{
 let content='[{"id":"original","summaryZh":"原文支持的摘要"}]';
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({choices:[{message:{content},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:15}})));
 const request={task:'select' as const,system:'Synthetic envelope test',data:{},schema:z.object({stories:z.array(z.object({id:z.literal('original'),summaryZh:z.string()}).strict()).length(1)}).strict(),model:DEFAULT_NEMOTRON_MODEL,timeoutMs:1000,maxOutputTokens:100};
 const budget=new Budget({maxCalls:2,inputRate:undefined,outputRate:undefined});
 const provider=new NvidiaProvider('fixture-not-key',budget,undefined,{maxFormatRepairs:0});
 const result=await provider.generateStructured(request);
 assert.deepEqual(result.data,{stories:[{id:'original',summaryZh:'原文支持的摘要'}]});
 assert.equal(result.formatTransformations?.[0].operation,'wrap_array');
 content='[{"id":"original","summaryZz":"不可偷偷改欄位"}]';
 await assert.rejects(()=>provider.generateStructured(request),/MODEL_SCHEMA_INVALID/);
});

test('selection can request the provider native strict JSON schema without changing writer defaults',async t=>{
 let payload:Record<string,unknown>={};
 t.mock.method(globalThis,'fetch',async(_url:unknown,init:RequestInit)=>{payload=JSON.parse(String(init.body));return new Response(JSON.stringify({choices:[{message:{content:'{"ok":true}'},finish_reason:'stop'}],usage:{prompt_tokens:10,completion_tokens:5}}));});
 const schema=z.object({ok:z.boolean()}).strict(),provider=new NvidiaProvider('fixture-not-key',new Budget({maxCalls:1,inputRate:undefined,outputRate:undefined}),undefined,{responseFormat:'json_schema',maxFormatRepairs:0});
 assert.deepEqual((await provider.generateStructured({task:'select',system:'Synthetic native format test',data:{},schema,model:DEFAULT_NEMOTRON_MODEL,timeoutMs:1000,maxOutputTokens:100})).data,{ok:true});
 const format=payload.response_format as {type:string;json_schema:{strict:boolean;schema:unknown}};
 assert.equal(format.type,'json_schema');assert.equal(format.json_schema.strict,true);assert.deepEqual(format.json_schema.schema,z.toJSONSchema(schema));
 const messages=payload.messages as {content:string}[];assert.ok(!messages[0].content.includes(JSON.stringify(z.toJSONSchema(schema))),'Native schema must not also be duplicated in the system message');
});
