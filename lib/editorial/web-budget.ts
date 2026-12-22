import {randomUUID} from 'node:crypto';
import type {BudgetPort} from '../providers/text';
import {googleTextRates} from '../providers/google';
import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';
import {authorizedBackfill} from './backfill';

type Reservation={id:string;jobId:string;tokens:number;input:number;output:number;cost:number;known:boolean;status:'reserved'|'settled'|'unknown'|'declined';at:string;httpStatus?:number;acknowledgedAt?:string;acknowledgement?:{notes:string;actor:string}};
type DailyUsage={version:number;calls:number;tokens:number;spent:number;reservations:Reservation[]};
const positive=(key:string,fallback:number)=>{const n=Number(process.env[key]);return Number.isFinite(n)&&n>0?n:fallback;};
export function webBudget(store:DocumentStore,jobId:string,onUsage:(input:number,output:number)=>Promise<void>,day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),scope?:{id:string;issueDate:string},provider:'nvidia'|'google'='nvidia',model?:string):BudgetPort{
 const key=WEB_PREFIX+'usage:'+(scope?'backfill:'+scope.id:day);
 const ratePrefix=provider==='google'?'GEMINI':'LLM';
 const defaultRates=provider==='google'?googleTextRates(model):null;
 return {
  async reserve(input,output){
   const grant=scope?await authorizedBackfill(store,scope.id,scope.issueDate):null;
   // Model-specific Gemini rates keep USD caps accurate for Flash-Lite and
   // conservative for Flash. Explicit env overrides remain supported.
   const id=randomUUID(),a=process.env[ratePrefix+'_INPUT_USD_PER_MILLION']??(defaultRates?String(defaultRates.input):undefined),b=process.env[ratePrefix+'_OUTPUT_USD_PER_MILLION']??(defaultRates?String(defaultRates.output):undefined);
   const known=!!a&&!!b&&Number.isFinite(Number(a))&&Number(a)>=0&&Number.isFinite(Number(b))&&Number(b)>=0;
   if(provider==='google'&&!known)throw Error('GEMINI_PRICING_NOT_CONFIGURED');
   const cost=known?(input*Number(a)+output*Number(b))/1e6:0;
   await changeDocument<DailyUsage>(store,key,()=>({version:0,calls:0,tokens:0,spent:0,reservations:[]}),v=>{
    if(v.reservations.some(r=>r.jobId===jobId&&r.status==='unknown'&&!r.acknowledgedAt))throw Error('USAGE_RECONCILIATION_REQUIRED');
    const reserved=v.reservations.filter(r=>r.status==='reserved').reduce((s,r)=>s+r.cost,0);
    if(v.calls+1>(grant?.limits.calls??positive('MAX_MODEL_CALLS',100))||v.tokens+input+output>(grant?.limits.tokens??positive('MAX_MODEL_TOKENS',200000))||v.spent+reserved+cost>(grant?.limits.usd??positive('DAILY_BUDGET_USD',2)))throw Error('BUDGET_EXCEEDED');
    v.calls++;v.tokens+=input+output;v.reservations.push({id,jobId,tokens:input+output,input:0,output:0,cost,known,status:'reserved',at:new Date().toISOString()});
   });return id;
  },
  async settle(ticket,usage){
   await changeDocument<DailyUsage>(store,key,()=>{throw Error('MISSING_BUDGET');},v=>{
    const r=v.reservations.find(r=>r.id===ticket);if(!r||r.status!=='reserved')throw Error('INVALID_BUDGET_TICKET');
    v.tokens+=usage.input_tokens+usage.output_tokens-r.tokens;r.input=usage.input_tokens;r.output=usage.output_tokens;r.status='settled';
    if(r.known){const a=process.env[ratePrefix+'_INPUT_USD_PER_MILLION']??(defaultRates?String(defaultRates.input):undefined),b=process.env[ratePrefix+'_OUTPUT_USD_PER_MILLION']??(defaultRates?String(defaultRates.output):undefined);v.spent+=(usage.input_tokens*Number(a)+usage.output_tokens*Number(b))/1e6;}
   });await onUsage(usage.input_tokens,usage.output_tokens);
  },
  async fail(ticket,rejection){await changeDocument<DailyUsage>(store,key,()=>{throw Error('MISSING_BUDGET');},v=>{const r=v.reservations.find(r=>r.id===ticket);if(r&&r.status==='reserved'){r.status=rejection&&[400,401,402,403,404,429].includes(rejection.httpStatus)?'declined':'unknown';if(rejection)r.httpStatus=rejection.httpStatus;v.spent+=r.cost;}});},
 };
}
