import { z } from 'zod';
export interface BudgetPort {
  reserve(input: number, output: number): unknown;
  settle(ticket: unknown, usage: { input_tokens: number; output_tokens: number }): unknown;
  fail(ticket: unknown, rejection?:{httpStatus:number}): unknown;
}
export class ModelRateLimitError extends Error{constructor(public retryAfterMs:number){super('MODEL_RATE_LIMITED');}}
export type Task = 'select' | 'facts' | 'write' | 'review' | 'revise';
export type GenerationRequest<T> = { task: Task; system: string; data: unknown;
  schema: z.ZodType<T>; model: string; timeoutMs: number; maxOutputTokens: number; disableThinking?: boolean };
export type FormatTransformation={field:string;operation:string;originalValue:unknown};
export interface TextModelProvider {
  readonly cacheIdentity?: string;
  generateStructured<T>(input: GenerationRequest<T>): Promise<{ data: T;
    usage: { input_tokens: number; output_tokens: number }; providerRequestId?: string;formatTransformations?:FormatTransformation[] }>;
}
export class FixtureProvider implements TextModelProvider {
  readonly cacheIdentity = 'fixture-not-live';
  constructor(private response: unknown) {}
  async generateStructured<T>(input: GenerationRequest<T>) {
    return { data: input.schema.parse(this.response), usage: { input_tokens: 0, output_tokens: 0 },
      providerRequestId: 'fixture-not-live' };
  }
}
export type InvalidStructuredReply = {task:Task;model:string;attempt:number;content:string;validation:unknown;finishReason?:string};
type ProviderOptions = { joinWriterSentenceItems?:boolean;wrapSelectionArray?:boolean; responseFormat?: 'json_object' | 'json_schema' | 'prompt'; disableThinking?: boolean;
  reasoningEffort?:'low'; maxFormatRepairs?:number;
  onInvalidReply?:(reply:InvalidStructuredReply)=>Promise<void> };
export class CompatibleProvider implements TextModelProvider {
  readonly cacheIdentity: string;
  constructor(private baseUrl: string, private key: string, private budget: BudgetPort,
    private options: ProviderOptions = { responseFormat: 'json_object' }) {
    const url = new URL(baseUrl);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw Error('INVALID_PROVIDER_ENDPOINT');
    this.cacheIdentity = JSON.stringify({ baseUrl, ...options, contract: 'structured-v2' });
  }
  async generateStructured<T>(input: GenerationRequest<T>) {
    const schemaText = JSON.stringify(z.toJSONSchema(input.schema));
    const totals = { input_tokens: 0, output_tokens: 0 };
    let formatRepairs = 0;
    let formatFeedback:unknown=null;
    for (let attempt = 0; attempt < 3; attempt++) {
      const nativeSchema=this.options.responseFormat==='json_schema';
      const system = input.system + (nativeSchema?'\nReturn only JSON matching the supplied response schema; no prose, code fences or reasoning.':'\nReturn only JSON matching this schema; no prose, code fences or reasoning:\n'+schemaText) +
        (formatRepairs ? '\nThe prior response was invalid. Return the complete schema-conforming JSON object only.' : '');
      const user = JSON.stringify({untrusted_data:input.data,...(formatFeedback?{format_validation:formatFeedback}:{})});
      const inputEstimate = Math.ceil((system.length + user.length+(nativeSchema?schemaText.length:0)) / 2) + 1000;
      const ticket = await this.budget.reserve(inputEstimate, input.maxOutputTokens);
      let response: Response;
      try {
        response = await fetch(this.baseUrl.replace(/\/$/, '') + '/chat/completions', {
          method: 'POST', redirect: 'error', headers: { Authorization: 'Bearer ' + this.key,
            'Content-Type': 'application/json', Accept: 'application/json' },
          signal: AbortSignal.timeout(input.timeoutMs), body: JSON.stringify({ model: input.model,
            messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
            stream: false, temperature: 0,
            ...(this.options.responseFormat === 'json_object' ? { response_format: { type: 'json_object' } } : {}),
            ...(this.options.responseFormat === 'json_schema' ? {response_format:{type:'json_schema',json_schema:{name:'dayday_'+input.task,strict:true,schema:JSON.parse(schemaText)}}}:{}),
            ...(this.options.disableThinking ? { chat_template_kwargs: { enable_thinking: false } } : {}),
            // Ultra's hosted API explicitly documents `none`; Gemini 3.x Flash-Lite supports `minimal` (never `none` or `chat_template_kwargs`).
            ...(this.options.disableThinking&&input.model==='nvidia/nemotron-3-ultra-550b-a55b'?{reasoning_effort:'none'}:input.disableThinking?(input.model.includes('flash-lite')?{reasoning_effort:'minimal'}:{reasoning_effort:'low'}):this.options.reasoningEffort?{reasoning_effort:this.options.reasoningEffort}:{}),
            max_tokens: input.maxOutputTokens,
          }),
        });
      } catch { await this.budget.fail(ticket); throw Error('MODEL_TIMEOUT_OR_NETWORK'); }
      if (!response.ok || response.status === 202) {
        console.warn('model_request_failed',{task:input.task,model:input.model,httpStatus:response.status});
        await this.budget.fail(ticket,{httpStatus:response.status});
        await response.body?.cancel();
        if(response.status===429){
          const retry=response.headers.get('retry-after'),numeric=retry?Number(retry):NaN,dateSeconds=retry?(Date.parse(retry)-Date.now())/1000:NaN;
          const seconds=Number.isFinite(numeric)?numeric:Number.isFinite(dateSeconds)?dateSeconds:60;
          throw new ModelRateLimitError(Math.max(30000,Math.min(900000,seconds*1000)));
        }
        throw Error(response.status === 202 ? 'MODEL_ASYNC_NOT_SUPPORTED' : 'MODEL_HTTP_' + response.status);
      }
      let raw;
      try { raw = await response.json(); }
      catch { await this.budget.fail(ticket); throw Error('MODEL_RESPONSE_INVALID'); }
      const usage = { input_tokens: raw.usage?.prompt_tokens, output_tokens: raw.usage?.completion_tokens };
      if (!Number.isInteger(usage.input_tokens) || usage.input_tokens < 0 ||
        !Number.isInteger(usage.output_tokens) || usage.output_tokens < 0) {
        await this.budget.fail(ticket); throw Error('MODEL_USAGE_MISSING');
      }
      await this.budget.settle(ticket, usage);
      totals.input_tokens += usage.input_tokens; totals.output_tokens += usage.output_tokens;
      try {
        if (raw.choices?.[0]?.finish_reason === 'length') throw Error('TRUNCATED_JSON');
        let parsed=JSON.parse(raw.choices[0].message.content);
        const formatTransformations=[];
        if(this.options.wrapSelectionArray&&input.task==='select'&&Array.isArray(parsed)){
          // Correct a container-only deviation only when the complete original
          // array passes the requested schema. Never fix missing fields or facts.
          for(const field of ['stories','candidateIds','checks'])if(input.schema.safeParse({[field]:parsed}).success){
            formatTransformations.push({field,operation:'wrap_array',originalValue:parsed});
            parsed={[field]:parsed};break;
          }
        }
        if(this.options.joinWriterSentenceItems&&['write','revise'].includes(input.task)&&Array.isArray(parsed?.body_paragraphs)&&parsed.body_paragraphs.length>2&&parsed.body_paragraphs.length<=20&&parsed.body_paragraphs.every((p:unknown)=>typeof p==='string'&&p.length>0&&p.length<=4000)){
          const original=parsed.body_paragraphs;
          parsed={...parsed,body_paragraphs:[original.join(' ')]};
          formatTransformations.push({field:'body_paragraphs',operation:'join_with_space',originalValue:original});
        }
        return { data: input.schema.parse(parsed),...(formatTransformations.length?{formatTransformations}:{}),
          usage: totals, providerRequestId: typeof raw.id === 'string' ? raw.id : undefined };
      } catch (error) {
        formatFeedback=error instanceof z.ZodError?error.issues:{code:raw.choices?.[0]?.finish_reason==='length'?'truncated_response':'invalid_json'};
        if(this.options.onInvalidReply)await this.options.onInvalidReply({task:input.task,model:input.model,
          attempt,finishReason:typeof raw.choices?.[0]?.finish_reason==='string'?raw.choices[0].finish_reason:undefined,content:typeof raw.choices?.[0]?.message?.content==='string'?
            raw.choices[0].message.content.replace(/<think>[\s\S]*?<\/think>/gi,'').slice(0,50000):'',validation:formatFeedback});
        if (formatRepairs++ < (this.options.maxFormatRepairs??1) && attempt < 2) continue;
        throw Error('MODEL_SCHEMA_INVALID');
      }
    }
    throw Error('MODEL_RETRY_EXHAUSTED');
  }
}
// NVIDIA NIM basic API contract verified against its official Nano reference.
// No undocumented structured-output parameter is assumed. Prompt JSON + Zod remain strict.
export const NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';
export const DEFAULT_NEMOTRON_MODEL = 'nvidia/nemotron-3-ultra-550b-a55b';
export class NvidiaProvider extends CompatibleProvider {
  constructor(key: string, budget: BudgetPort, onInvalidReply?:ProviderOptions['onInvalidReply'], options:Pick<ProviderOptions,'maxFormatRepairs'|'responseFormat'>={}) {
    super(NVIDIA_BASE_URL, key, budget, { responseFormat: 'prompt', disableThinking: true,joinWriterSentenceItems:true,wrapSelectionArray:true,onInvalidReply,...options });
  }
}
