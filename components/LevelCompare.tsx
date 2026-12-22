'use client';
import {useEffect,useState} from 'react';
import {ArrowRightLeft} from 'lucide-react';
import {editions,editionKeys,type Edition} from '../config/editions';
import type {ArticleView,EditionView} from '../lib/schemas/edition';

const issueCache=new Map<string,EditionView>();

export function LevelCompare({
 date,
 currentEdition,
 storyId,
 onSwitchEdition,
}:{
 date:string;
 currentEdition:Edition;
 storyId:string;
 onSwitchEdition:(edition:Edition)=>void;
}){
 const others=editionKeys.filter(e=>e!==currentEdition);
 const defaultTarget:Edition=currentEdition==='elementary'?'junior':currentEdition==='junior'?'senior':'junior';
 const [open,setOpen]=useState(false);
 const [target,setTarget]=useState<Edition>(defaultTarget);
 const [status,setStatus]=useState<'idle'|'loading'|'ready'|'failed'>('idle');
 const [article,setArticle]=useState<ArticleView|null>(null);

 useEffect(()=>{
  if(target===currentEdition)setTarget(defaultTarget);
 },[currentEdition,defaultTarget,target]);

 useEffect(()=>{
  if(!open)return;
  const cacheKey=`${date}:${target}`;
  const cached=issueCache.get(cacheKey);
  if(cached){
   setArticle(cached.articles.find(a=>a.storyId===storyId)??null);
   setStatus('ready');
   return;
  }
  const controller=new AbortController();
  setStatus('loading');
  fetch(`/api/issues/${encodeURIComponent(date)}?edition=${target}`,{signal:controller.signal})
   .then(async res=>{
    if(!res.ok)throw Error('COMPARE_UNAVAILABLE');
    const data=await res.json() as {issue?:EditionView};
    if(!data.issue)throw Error('COMPARE_UNAVAILABLE');
    issueCache.set(cacheKey,data.issue);
    if(!controller.signal.aborted){
     setArticle(data.issue.articles.find(a=>a.storyId===storyId)??null);
     setStatus('ready');
    }
   })
   .catch(err=>{
    if(err instanceof DOMException&&err.name==='AbortError')return;
    if(!controller.signal.aborted)setStatus('failed');
   });
  return()=>controller.abort();
 },[open,date,target,storyId]);

 return <details className="level-compare" onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary><ArrowRightLeft size={13} aria-hidden="true"/> 跨程度對照 · 看看{editions[target].label}怎麼寫</summary>
  <div className="level-compare-body">
   <div className="level-compare-bar" role="group" aria-label="選擇對照程度">
    {others.map(e=><button key={e} type="button" aria-pressed={target===e} onClick={()=>setTarget(e)}>
     {editions[e].label} ({editions[e].cefr})
    </button>)}
    <button type="button" className="level-compare-switch" onClick={()=>onSwitchEdition(target)}>
     整期切到{editions[target].label} →
    </button>
   </div>
   {status==='loading'&&<p className="level-compare-note">正在載入{editions[target].label}內容…</p>}
   {status==='failed'&&<p className="level-compare-note" role="status">暫時無法載入對照版本，可直接切換程度閱讀。</p>}
   {status==='ready'&&article&&<div className="level-compare-preview" lang="en">
    <h4>{article.headline}</h4>
    {article.bodyParagraphs.map((p,i)=><p key={i}>{p}</p>)}
    <small>{editions[target].label} · {editions[target].cefr} · {article.wordCount} words</small>
   </div>}
  </div>
 </details>;
}
