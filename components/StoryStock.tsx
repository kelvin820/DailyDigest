'use client';
import {useEffect,useState} from 'react';
import {editorialFetch} from './EditorGate';
type Stock={ready:number;preparing:number;failed:number;items:{id:string;title:string;status:string;claimedFor?:string}[]};
export function StoryStock(){
 const [stock,setStock]=useState<Stock|null>(null);
 useEffect(()=>{let active=true,timer:ReturnType<typeof setTimeout>;let reads=0;
  async function load(){try{const data=await editorialFetch('/api/editorial/story-stock');if(!active)return;setStock(data);if(data.preparing&&reads++<8)timer=setTimeout(load,60000);}catch{/* The editor gate owns authentication feedback. */}}
  void load();return()=>{active=false;clearTimeout(timer);};
 },[]);
 if(!stock)return null;
 return <section className="editor-progress"><h3>備稿庫</h3><p>已完成 {stock.ready} 個故事（{stock.ready*3} 篇分級文章與配圖） · 製作中 {stock.preparing} 個 · 待處理 {stock.failed} 個</p><p>分散時間逐篇準備；每期挑選四個已完成故事，累積八個後暫停備稿。</p>{stock.items.length>0&&<ul>{stock.items.map(item=><li key={item.id}>{item.title} · {item.claimedFor?'已安排 '+item.claimedFor:item.status==='ready'?'可用':item.status==='preparing'?'製作中':'已保留，暫不重試'}</li>)}</ul>}</section>;
}
