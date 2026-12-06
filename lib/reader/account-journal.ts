'use client';
import {delta,settingRecords,operationSchema,newer,type Operation} from './account-records';
export const pendingKey=(id:string)=>'dd:pending:v1:'+id+':';
export const cloudKey=(id:string)=>'dd:cloud:v1:'+id;
export function subscribeAccount(id:string,notify:()=>void){
 const local=(event:Event)=>{if((event as CustomEvent<string>).detail===id)notify();};
 const remote=(event:StorageEvent)=>{if(event.newValue&&event.key?.startsWith(pendingKey(id)))notify();};
 window.addEventListener('dayday-account-change',local);window.addEventListener('storage',remote);
 return()=>{window.removeEventListener('dayday-account-change',local);window.removeEventListener('storage',remote);};
}
function allPending(id:string):Operation[]{
 const rows:Operation[]=[];
 // Each operation has its own key: independent tabs cannot overwrite one journal array.
 for(let i=0;i<window.localStorage.length;i++){
  const key=window.localStorage.key(i);if(!key?.startsWith(pendingKey(id)))continue;
  try{const p=operationSchema.safeParse(JSON.parse(window.localStorage.getItem(key)||'null'));if(p.success)rows.push(p.data);}catch{}
 }
 return rows;
}
export function pendingOperations(id:string):Operation[]{
 const latest=new Map<string,Operation>();
 for(const op of allPending(id)){const old=latest.get(op.key);if(!old||newer(op,old))latest.set(op.key,op);}
 return [...latest.values()];
}
export function acknowledgeOperations(id:string,sent:Operation[]){
 const acknowledged=new Map(sent.map(o=>[o.key,o]));
 for(const op of allPending(id)){const ack=acknowledged.get(op.key);if(ack&&!newer(op,ack))window.localStorage.removeItem(pendingKey(id)+op.op_id);}
}
export function queueChanges(id:string,changes:Record<string,unknown>){
 if(!Object.keys(changes).length)return;
 const pending=new Map(pendingOperations(id).map(o=>[o.key,o]));
 for(const [key,value]of Object.entries(changes)){
  const previous=pending.get(key),now=new Date(Math.max(Date.now(),previous?Date.parse(previous.changed_at)+1:0)).toISOString();
  const op={key,value:value as Operation['value'],changed_at:now,op_id:crypto.randomUUID()};
  window.localStorage.setItem(pendingKey(id)+op.op_id,JSON.stringify(op));
 }
 window.dispatchEvent(new CustomEvent('dayday-account-change',{detail:id}));
}
export function journalSetting(key:string,before:string|null,after:string|null){
 const match=key.match(/(?:^dd:learning:v1:|^dd:quiz:v1:|^dd:view:v1:|^dd:|^dd-edition:)(account:([a-f0-9-]{36}))(?:[:]|$)/);
 if(!match)return;
 queueChanges(match[2],delta(settingRecords(key,before,match[1]),settingRecords(key,after,match[1])));
}
