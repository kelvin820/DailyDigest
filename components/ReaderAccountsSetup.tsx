'use client';
import {useState} from 'react';
export function ReaderAccountsSetup(){
 const [status,setStatus]=useState(''),[busy,setBusy]=useState(false);
 async function run(migrate:boolean){
  setBusy(true);setStatus('正在檢查…');
  try{
   const r=await fetch('/api/editorial/setup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:migrate?'reader-migrate':'reader-status'})}),data=await r.json();
   if(!r.ok)throw Error(data.message||data.error);
   setStatus(JSON.stringify(data,null,2));
  }catch(error){setStatus(error instanceof Error?error.message:'未完成，請重試');}finally{setBusy(false);}
 }
 return <section><h2>讀者帳號資料庫</h2><p>先在編輯室解鎖。安裝只新增讀者權限與同步資料表，並收緊舊版歷史期刊的讀取權限。</p><button disabled={busy} onClick={()=>run(false)}>檢查帳號設定</button> <button disabled={busy} onClick={()=>run(true)}>安裝讀者帳號資料表</button><pre role="status">{status}</pre></section>;
}
