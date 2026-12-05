// Explicit provider-contract probe; synthetic policy cases, never published news.
import {z} from 'zod';
import {randomUUID} from 'node:crypto';
import {webBudget} from '../lib/editorial/web-budget';
import {databaseConfiguration,documentStore} from '../lib/editorial/web-store';
import {NVIDIA_BASE_URL,DEFAULT_NEMOTRON_MODEL} from '../lib/providers/text';
if(process.env.DD_MODEL_FORMAT_PROBE!=='1'||process.env.VERCEL_ENV!=='production')throw Error('EXPLICIT_FORMAT_PROBE_REQUIRED');
const config=databaseConfiguration();if(new URL(config.url||'').hostname!=='oaeihtxvtljnpzuxqtvc.supabase.co')throw Error('FORMAT_PROBE_PROJECT_MISMATCH');
const schema=z.object({checks:z.array(z.object({id:z.enum(['S1','S2','S3']),studentSuitable:z.boolean(),reasonZh:z.string().max(100)}).strict()).length(3)}).strict();
const configured=process.env.SELECTOR_MODEL||process.env.WRITER_MODEL||DEFAULT_NEMOTRON_MODEL;
const models=[{label:'configured',model:configured},...(configured===DEFAULT_NEMOTRON_MODEL?[]:[{label:'ultra',model:DEFAULT_NEMOTRON_MODEL}])];
for(const {label,model} of models)for(const format of ['json_object','json_schema']){
 const id=randomUUID(),budget=webBudget(documentStore(),'format-probe:'+id,async()=>{},'format-probe:'+id),ticket=await budget.reserve(1500,1200);
 const response=await fetch(NVIDIA_BASE_URL+'/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+process.env.LLM_API_KEY?.trim(),'Content-Type':'application/json'},signal:AbortSignal.timeout(60000),body:JSON.stringify({model,stream:false,temperature:0,max_tokens:1200,chat_template_kwargs:{enable_thinking:false},...(model===DEFAULT_NEMOTRON_MODEL?{reasoning_effort:'none'}:{}),response_format:format==='json_object'?{type:'json_object'}:{type:'json_schema',json_schema:{name:'school_news_policy',strict:true,schema:z.toJSONSchema(schema)}},messages:[{role:'system',content:'Assess synthetic school-news policy cases, not real current news. Return data as {"checks":[...]}, never a JSON schema. Verified leadership changes, peaceful obituaries and elections can be adapted neutrally for school editions; do not reject politics, finance or death categorically. Use the supplied IDs and give a short Traditional Chinese reason. Required data schema: '+JSON.stringify(z.toJSONSchema(schema))},{role:'user',content:JSON.stringify({cases:[{id:'S1',facts:'A major company confirmed a CEO transition. The proposed student text discusses company leadership without private allegations.'},{id:'S2',facts:'A well-known investor died peacefully. The proposed text describes his life, learning and charitable work without graphic details.'},{id:'S3',facts:'Voters chose mayors in a scheduled election. The proposed text explains voting and local public services neutrally.'}]})}]})});
 if(!response.ok){await budget.fail(ticket,{httpStatus:response.status});console.log('MODEL_FORMAT_PROBE '+JSON.stringify({model:label,format,status:response.status,accepted:false,error:(await response.text()).slice(0,300)}));continue;}
 const data=await response.json(),usage={input_tokens:data.usage?.prompt_tokens,output_tokens:data.usage?.completion_tokens};
 if(!Number.isInteger(usage.input_tokens)||!Number.isInteger(usage.output_tokens)){await budget.fail(ticket);throw Error('PROBE_USAGE_MISSING');}
 await budget.settle(ticket,usage);let parsed:unknown;try{parsed=JSON.parse(data.choices?.[0]?.message?.content);}catch{}
 const valid=schema.safeParse(parsed);
 console.log('MODEL_FORMAT_PROBE '+JSON.stringify({model:label,format,status:response.status,valid:valid.success,usage,result:valid.success?valid.data:undefined,validation:valid.success?undefined:valid.error.issues}));
}
