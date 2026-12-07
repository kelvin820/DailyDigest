'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {listSettings,readSetting,writeSetting} from '../lib/reader/storage';
import {cloudKey,acknowledgeOperations,pendingOperations,queueChanges,subscribeAccount} from '../lib/reader/account-journal';
import {mergeOperations,recordsLearning,settingRecords,operationSchema,viewId,type Operation,type Records} from '../lib/reader/account-records';
function materialize(id:string,operations:Operation[]){
 const scope='account:'+id,records:Records=Object.fromEntries(operations.map(o=>[o.key,o.value]));
 writeSetting('dd:learning:v1:'+scope+':reader-1',JSON.stringify(recordsLearning(records)),true);
 const quiz='dd:quiz:v1:'+scope+':reader-1:',legacy='dd:'+scope+':reader-1:';
 const views='dd:view:v1:'+scope+':';
 const keys=new Set<string>();
 for(const [key,value]of Object.entries(records)){
  if(key.startsWith('quiz:')){const target=quiz+key.slice(5);keys.add(target);writeSetting(target,value===null?null:JSON.stringify(value),true);}
  if(key.startsWith('legacy:')){const target=legacy+key.slice(7);keys.add(target);writeSetting(target,value as string|null,true);}
  if(key.startsWith('view:')){const target=views+key.slice(5);keys.add(target);writeSetting(target,value===null?null:JSON.stringify(value),true);}
 }
 for(const [key]of [...listSettings(quiz),...listSettings(legacy),...listSettings(views)])if(!keys.has(key))writeSetting(key,null,true);
 if('edition'in records)writeSetting('dd-edition:'+scope,records.edition as string|null,true);
}
export function AccountSync({scope,allowImport=false,view}:{scope:string;allowImport?:boolean;view?:{issueDate:string;edition:'elementary'|'junior'|'senior';storyId:string|null}}){
 const id=scope.startsWith('account:')?scope.slice(8):null;
 const [status,setStatus]=useState(id?'正在同步…':'紀錄只儲存在此瀏覽器'),[importedOwner,setImported]=useState<string|null>(null),[readyOwner,setReady]=useState<string|null>(null);
 const imported=!!id&&importedOwner===id,ready=!!id&&readyOwner===id;
 const date=view?.issueDate,edition=view?.edition,storyId=view?.storyId;
 useEffect(()=>{
  if(!date||!edition)return;
  const entry={issueDate:date,edition,storyId:storyId??null,viewedAt:new Date().toISOString()};
  writeSetting('dd:view:v1:'+scope+':'+viewId(entry),JSON.stringify(entry));
 },[scope,date,edition,storyId]);
 useEffect(()=>{
  if(!id)return;
  let stopped=false,busy=false,timer:ReturnType<typeof setTimeout>|undefined;
  const controller=new AbortController();
  const requestSignal=()=>AbortSignal.any([controller.signal,AbortSignal.timeout(15000)]);
  async function sync(){
   if(stopped||busy||!id)return;busy=true;let succeeded=false;
   try{
    const batch=pendingOperations(id);
    for(let i=0;i<batch.length;i+=200){
     const sent=batch.slice(i,i+200),response:Response=await fetch('/api/reader/sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ownerId:id,operations:sent}),signal:requestSignal()});
     if(!response.ok)throw Error(response.status===401||response.status===403?'session':'network');
     const ack:{ownerId:string;accepted:string[]}=await response.json();if(ack.ownerId!==id)throw Error('session');
     const accepted=new Set(ack.accepted as string[]);
     acknowledgeOperations(id,sent.filter(o=>accepted.has(o.op_id)));
    }
    const response=await fetch('/api/reader/sync',{cache:'no-store',signal:requestSignal()});
    if(!response.ok)throw Error(response.status===401?'session':'network');
    const data=await response.json();if(data.ownerId!==id)throw Error('session');
    const remote=operationSchema.array().parse(data.records);
    localStorage.setItem(cloudKey(id),JSON.stringify(remote));
    if(!stopped)materialize(id,mergeOperations(remote,pendingOperations(id)));
    if(!stopped)setStatus(pendingOperations(id).length?'尚有紀錄待同步':'已同步到帳號');
    succeeded=true;
    if(!stopped)setReady(id);
   }catch(error){if(!stopped)setStatus(error instanceof Error&&error.message==='session'?'登入已過期，請重新登入；本機紀錄仍保留':'目前離線或同步未完成，紀錄已留在此裝置，連線後會重試');}
   finally{busy=false;if(timer)clearTimeout(timer);if(!stopped)timer=setTimeout(sync,succeeded&&pendingOperations(id).length?1200:30000);}
  }
  const schedule=()=>{if(timer)clearTimeout(timer);timer=setTimeout(sync,1200);};
  const onFocus=()=>{if(timer)clearTimeout(timer);void sync();};
  const unsub=subscribeAccount(id,schedule);window.addEventListener('online',onFocus);window.addEventListener('focus',onFocus);
  void sync();
  return()=>{stopped=true;controller.abort();if(timer)clearTimeout(timer);unsub();window.removeEventListener('online',onFocus);window.removeEventListener('focus',onFocus);};
 },[id]);
 function importGuest(){
  if(!id||!ready)return;
  const guest='preview',saved=readSetting('dd-profile:'+guest),profile=['reader-1','reader-2','reader-3'].includes(saved||'')?saved!:'reader-1',records:Records={};
  for(const [key,raw]of listSettings('dd'))Object.assign(records,settingRecords(key,raw,guest,profile));
  const current=new Set<string>();
  try{for(const op of operationSchema.array().parse(JSON.parse(localStorage.getItem(cloudKey(id))||'[]')))current.add(op.key);}catch{}
  for(const op of pendingOperations(id))current.add(op.key);
  const added=Object.fromEntries(Object.entries(records).filter(([key])=>!current.has(key)));
  try{queueChanges(id,added);const pending=pendingOperations(id);let remote:Operation[]=[];try{remote=operationSchema.array().parse(JSON.parse(localStorage.getItem(cloudKey(id))||'[]'));}catch{}
   materialize(id,mergeOperations(remote,pending));setImported(id);setStatus('本機紀錄已匯入，正在等待同步');
  }catch{setStatus('瀏覽器儲存空間不足，請保留本機紀錄並稍後再試');}
 }
 return <section className="account-sync" aria-label="帳號與同步"><p role="status">{status} · <Link href="/account">{id?'我的帳號':'登入以同步'}</Link></p>
 {allowImport&&id&&<><p>這是共用電腦嗎？請確認本機紀錄屬於你，再匯入。目前帳號已有的紀錄會保留。</p><button onClick={importGuest} disabled={imported||!ready}>{imported?'已匯入此瀏覽器的紀錄':!ready?'連線完成後可匯入本機紀錄':'匯入這個瀏覽器的閱讀紀錄'}</button></>}</section>;
}
