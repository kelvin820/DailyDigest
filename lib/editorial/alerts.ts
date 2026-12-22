import {hash} from '../pipeline/state.mjs';
import {siteUrl} from '../site-url';
import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';

export type PublicationAlertInput={
 date:string;
 status:'blocked'|'missed_deadline'|'failed';
 reason?:string;
};

type AlertReceipt={version:number;lastSentAt:number;count:number};

const COOLDOWN_MS=6*3600_000;

function sanitizeReason(reason?:string){
 if(!reason)return 'UNKNOWN';
 return reason.replace(/https?:\/\/\S+/g,'[url]').replace(/\s+/g,' ').trim().slice(0,140)||'UNKNOWN';
}

export function buildAlertPayload(webhookUrl:string,input:PublicationAlertInput,env:Record<string,string|undefined>=process.env){
 const reason=sanitizeReason(input.reason);
 const monitorUrl=siteUrl(env)+'/api/publication-monitor';
 const label=input.status==='missed_deadline'?'⚠️ 出刊逾時未發布':'⚠️ 自動出刊受阻';
 const summary=`[Daily Digest] ${label}\n期別：${input.date}\n狀態：${input.status}\n原因：${reason}\n監控：${monitorUrl}`;
 let host='';
 try{host=new URL(webhookUrl).hostname.toLowerCase();}catch{throw Error('INVALID_ALERT_WEBHOOK_URL');}
 if(host==='discord.com'||host==='discordapp.com'||host.endsWith('.discord.com'))return {content:summary};
 if(host==='hooks.slack.com'||host.endsWith('.slack.com'))return {text:summary};
 if(host==='api.telegram.org'){
  const chatId=env.ALERT_TELEGRAM_CHAT_ID?.trim();
  if(!chatId)throw Error('ALERT_TELEGRAM_CHAT_ID_MISSING');
  return {chat_id:chatId,text:summary,disable_web_page_preview:true};
 }
 return {event:'publication_alert',date:input.date,status:input.status,reason,monitorUrl,at:new Date().toISOString(),text:summary};
}

export async function sendPublicationAlert(
 store:DocumentStore,
 input:PublicationAlertInput,
 options:{env?:Record<string,string|undefined>;now?:number;fetcher?:typeof fetch}={},
){
 const env=options.env??process.env;
 const webhookUrl=env.ALERT_WEBHOOK_URL?.trim();
 if(!webhookUrl||!/^https:\/\//.test(webhookUrl))return {sent:false as const,reason:'unconfigured' as const};
 const now=options.now??Date.now();
 const cleanReason=sanitizeReason(input.reason);
 const key=WEB_PREFIX+'alert-sent:'+hash({date:input.date,status:input.status,reason:cleanReason});
 const existing=await store.get<AlertReceipt>(key);
 if(existing&&now-existing.lastSentAt<COOLDOWN_MS)return {sent:false as const,reason:'cooldown' as const};
 let payload:Record<string,unknown>;
 try{payload=buildAlertPayload(webhookUrl,{...input,reason:cleanReason},env);}
 catch{return {sent:false as const,reason:'invalid_config' as const};}
 try{
  const res=await (options.fetcher??fetch)(webhookUrl,{
   method:'POST',
   redirect:'error',
   headers:{'Content-Type':'application/json'},
   body:JSON.stringify(payload),
   signal:AbortSignal.timeout(8000),
  });
  if(!res.ok){console.warn('publication_alert_http_error',{status:res.status});return {sent:false as const,reason:'http_error' as const};}
  await changeDocument<AlertReceipt>(store,key,()=>({version:0,lastSentAt:0,count:0}),r=>{r.lastSentAt=now;r.count++;});
  return {sent:true as const};
 }catch{
  console.warn('publication_alert_failed',{date:input.date,status:input.status});
  return {sent:false as const,reason:'network_error' as const};
 }
}
