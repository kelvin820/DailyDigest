'use client';
import {useState,useSyncExternalStore} from 'react';
import type {ArticleView} from '../lib/schemas/edition';
import type {Edition} from '../config/editions';
import {categories} from '../config/editions';
import {lineShareUrl,storySharePath,type ShareCard} from '../lib/reader/sharing';

const subscribe=()=>()=>{};
function useShareOrigin(){return useSyncExternalStore(subscribe,()=>window.location.origin,()=>'');}
function useSystemShare(){return useSyncExternalStore(subscribe,()=>typeof navigator.share==='function',()=>false);}

export function buildArticleShareCard(article:ArticleView,date:string,edition:Edition,url:string):ShareCard{
 const first=article.vocabulary[0];
 return {
  date,
  edition,
  url,
  headline:article.headline,
  category:categories[article.category],
  ...(first?{word:{term:first.term,meaning:first.meaningZhHant}}:{}),
 };
}

export function ArticleShare({article,date,edition}:{article:ArticleView;date:string;edition:Edition}){
 const origin=useShareOrigin(),system=useSystemShare(),[message,setMessage]=useState(''),[busy,setBusy]=useState(false),[manual,setManual]=useState(false);
 const path=storySharePath(date,edition,article.storyId),url=origin+path;
 async function copy(){try{await navigator.clipboard.writeText(url);setManual(false);setMessage('已複製這篇文章與目前程度的連結。');}catch{setManual(true);setMessage('請選取下方連結複製。');}}
 async function share(){try{await navigator.share({title:article.headline,text:'Daily Digest by DayDay',url});setMessage('已開啟系統分享。');}catch(e){if(!(e instanceof Error&&e.name==='AbortError'))setMessage('暫時無法分享，請改用複製連結。');}}
 async function card(){
  setBusy(true);setMessage('正在製作分享圖…');
  try{
   const {drawShareCard,downloadShareCard}=await import('../lib/reader/share-canvas');
   const blob=await drawShareCard(buildArticleShareCard(article,date,edition,url));
   downloadShareCard(blob,`DD_${date}_${edition}_${article.order}_share.png`);
   setMessage('分享圖已下載。');
  }catch{setMessage('分享圖暫時無法製作，請稍後再試或複製連結。');}
  finally{setBusy(false);}
 }
 return <details className="article-sharing"><summary>分享這篇 · {edition==='elementary'?'國小':edition==='junior'?'國中':'高中'}版</summary><div className="share-buttons">
  {system&&<button type="button" onClick={()=>void share()}>系統分享</button>}
  <button type="button" onClick={()=>void copy()}>複製此版本連結</button>
  <a href={origin?lineShareUrl(url):undefined} target="_blank" rel="noopener noreferrer">LINE 分享</a>
  <button type="button" disabled={busy||!origin} onClick={()=>void card()}>下載分享圖 PNG</button>
 </div>{manual&&<input aria-label="此篇文章分享連結" readOnly value={url} onFocus={e=>e.currentTarget.select()}/>}<span role="status">{message}</span></details>;
}

export function CompletionShare({date,edition,count,streak}:{date:string;edition:Edition;count:number;streak:number}){
 const origin=useShareOrigin(),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function download(){
  setBusy(true);setMessage('正在製作本期成果圖…');
  try{
   const {drawShareCard,downloadShareCard}=await import('../lib/reader/share-canvas');
   const data:ShareCard={date,edition,url:origin+`/issues/${date}?edition=${edition}`,headline:'本期完成',completion:{count,streak}};
   downloadShareCard(await drawShareCard(data),`DD_${date}_${edition}_completed.png`);
   setMessage('本期成果圖已下載。');
  }catch{setMessage('成果圖暫時無法製作，請稍後再試。');}
  finally{setBusy(false);}
 }
 return <div className="completion-sharing"><button type="button" disabled={busy||!origin} onClick={()=>void download()}>分享本期閱讀成果 PNG</button>{message&&<span role="status">{message}</span>}</div>;
}
