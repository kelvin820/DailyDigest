'use client';
import {useEffect,useState} from 'react';
import type {Edition} from '../config/editions';
import type {ArticleTranslation as Translation} from '../lib/reader/translation';

export function ArticleTranslation({date,edition,storyId}:{date:string;edition:Edition;storyId:string}){
 const [open,setOpen]=useState(false),[value,setValue]=useState<Translation|null>(null),[error,setError]=useState('');
 useEffect(()=>{
  if(!open||value||error)return;
  const controller=new AbortController();let timer:ReturnType<typeof setTimeout>|undefined,tries=0;
  const load=async()=>{try{
   const response=await fetch('/api/reader/translation',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({date,edition,storyId}),signal:controller.signal});
   if(response.status===202&&tries++<20){timer=setTimeout(load,3000);return;}
   if(!response.ok)throw Error();const data=await response.json();if(data.status!=='ready'||!data.translation)throw Error();setValue(data.translation);
  }catch{if(!controller.signal.aborted)setError('暫時無法取得翻譯，請稍後再試。');}};
  void load();return ()=>{controller.abort();if(timer)clearTimeout(timer);};
 },[open,value,error,date,edition,storyId]);
 return <details className="article-translation" onToggle={event=>setOpen(event.currentTarget.open)}><summary>中文翻譯</summary>
  {open&&(value?<div lang="zh-Hant"><h3>{value.headline}</h3>{value.paragraphs.map((paragraph,index)=><p key={index}>{paragraph}</p>)}</div>:error?<p role="status">{error} <button type="button" onClick={()=>setError('')}>重試</button></p>:<p role="status" aria-live="polite">正在準備中文翻譯…</p>)}
 </details>;
}
