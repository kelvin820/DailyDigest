'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {Bookmark,Check,Volume2,X} from 'lucide-react';
import type {Edition} from '../config/editions';
import type {ArticleView} from '../lib/schemas/edition';
import {cardId,type LearningState} from '../lib/reader/learning';
import type {WordLookup} from '../lib/reader/word-lookup';
import type {ArticleGlossaryMap} from '../lib/reader/word-glossary';

export type SelectedWordTarget={
 article:ArticleView;
 word:string;
 sentence:string;
 triggerEl:HTMLButtonElement|null;
};

type LookupState=
 |{status:'loading'}
 |{status:'ready';lookup:WordLookup;sentence:string;source:'glossary'|'ai'}
 |{status:'unavailable';message:string};

const clientCache=new Map<string,{lookup:WordLookup;sentence:string}>();

function speakWord(word:string){
 if(typeof window==='undefined'||typeof window.speechSynthesis?.speak!=='function')return;
 try{
  window.speechSynthesis.cancel();
  const u=new SpeechSynthesisUtterance(word);
  u.lang='en-US';
  u.rate=0.92;
  const voice=(window.speechSynthesis.getVoices?.()??[]).find(v=>v.lang.toLowerCase()==='en-us');
  if(voice)u.voice=voice;
  window.speechSynthesis.speak(u);
 }catch{/* ignore browser speech errors */}
}

function normalizeClientWord(raw:string){
 return raw.trim().replace(/^[^A-Za-z]+|[^A-Za-z]+$/g,'').toLowerCase();
}

export function WordLookupPopover({
 target,
 date,
 edition,
 liveLookup,
 preloadedGlossary,
 cards,
 onSaveCustomWord,
 onClose,
}:{
 target:SelectedWordTarget|null;
 date:string;
 edition:Edition;
 liveLookup:boolean;
 preloadedGlossary?:Record<string,ArticleGlossaryMap>;
 cards:LearningState['cards'];
 onSaveCustomWord:(storyId:string,item:{term:string;definitionEn:string;meaningZhHant:string;example?:string})=>void;
 onClose:()=>void;
}){
 const popoverId=useId();
 const panelRef=useRef<HTMLDivElement|null>(null);
 const closeBtnRef=useRef<HTMLButtonElement|null>(null);
 const [state,setState]=useState<LookupState>({status:'loading'});

 useEffect(()=>{
  const el=panelRef.current;
  if(!target||!el)return;
  // Use native Top-Layer Popover API when supported; gracefully fall back to fixed sheet.
  const supportsPopover=typeof el.showPopover==='function';
  if(supportsPopover){
   try{
    if(!el.matches(':popover-open'))el.showPopover();
   }catch{/* ignore if already open */}
  }
  const onToggle=(ev:Event)=>{
   const toggleEvent=ev as Event&{newState?:string};
   if(toggleEvent.newState==='closed'){
    target.triggerEl?.focus();
    onClose();
   }
  };
  const onKeyDown=(ev:KeyboardEvent)=>{
   if(ev.key==='Escape'&&!supportsPopover){
    ev.preventDefault();
    target.triggerEl?.focus();
    onClose();
   }
  };
  const onPointerDown=(ev:PointerEvent)=>{
   if(supportsPopover)return;
   const node=ev.target as Node|null;
   if(node&&!el.contains(node)&&node!==target.triggerEl)onClose();
  };
  el.addEventListener('toggle',onToggle);
  window.addEventListener('keydown',onKeyDown);
  window.addEventListener('pointerdown',onPointerDown);
  closeBtnRef.current?.focus();
  return()=>{
   el.removeEventListener('toggle',onToggle);
   window.removeEventListener('keydown',onKeyDown);
   window.removeEventListener('pointerdown',onPointerDown);
  };
 },[target,onClose]);

 useEffect(()=>{
  if(!target)return;
  const cleaned=normalizeClientWord(target.word);
  if(!cleaned){setState({status:'unavailable',message:'這不是可查詢的英文單字。'});return;}
  // 1. Instant match against pre-generated full-article contextual glossary (0ms, includes IPA & POS).
  const preloaded=preloadedGlossary?.[target.article.storyId]?.[cleaned];
  if(preloaded){
   setState({status:'ready',source:'ai',sentence:target.sentence,lookup:preloaded});
   return;
  }
  // 2. Instant match against the article's built-in curated vocabulary.
  const glossary=target.article.vocabulary.find(v=>{
   const termLower=v.term.toLowerCase();
   return termLower===cleaned||termLower.split(/\s+/).includes(cleaned);
  });
  if(glossary){
   setState({
    status:'ready',
    source:'glossary',
    sentence:target.sentence,
    lookup:{
     word:glossary.term,
     lemma:glossary.term,
     partOfSpeech:'重點生詞',
     ipa:'',
     contextMeaningZhHant:glossary.meaningZhHant,
     definitionEn:glossary.definitionEn,
    },
   });
   return;
  }
  const cacheKey=`${date}:${edition}:${target.article.storyId}:${cleaned}:${target.sentence.slice(0,80)}`;
  const hit=clientCache.get(cacheKey);
  if(hit){
   setState({status:'ready',source:'ai',lookup:hit.lookup,sentence:hit.sentence});
   return;
  }
  if(!liveLookup){
   setState({status:'unavailable',message:'試閱刊僅提供內建生詞即時解說；正式期刊可點查任一英文單字。'});
   return;
  }
  const controller=new AbortController();
  setState({status:'loading'});
  (async()=>{
   try{
    for(let attempt=0;attempt<2;attempt++){
     const res=await fetch('/api/reader/lookup',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({date,edition,storyId:target.article.storyId,word:cleaned}),
      signal:controller.signal,
     });
     if(res.status===202&&attempt===0){
      await new Promise<void>((resolve,reject)=>{
       const t=window.setTimeout(resolve,1800);
       controller.signal.addEventListener('abort',()=>{window.clearTimeout(t);reject(new DOMException('Aborted','AbortError'));},{once:true});
      });
      continue;
     }
     if(!res.ok)throw Error('LOOKUP_UNAVAILABLE');
     const data=await res.json() as {status:string;lookup?:WordLookup;sentence?:string};
     if(data.status==='ready'&&data.lookup){
      const result={lookup:data.lookup,sentence:data.sentence||target.sentence};
      clientCache.set(cacheKey,result);
      if(!controller.signal.aborted)setState({status:'ready',source:'ai',lookup:result.lookup,sentence:result.sentence});
      return;
     }
    }
    if(!controller.signal.aborted)setState({status:'unavailable',message:'查詞服務暫時忙碌，稍後再試一次。'});
   }catch(err){
    if(err instanceof DOMException&&err.name==='AbortError')return;
    if(!controller.signal.aborted)setState({status:'unavailable',message:'暫時無法查詢此單字，可先聽發音或稍後再試。'});
   }
  })();
  return()=>controller.abort();
 },[target,date,edition,liveLookup,preloadedGlossary]);

 if(!target)return null;

 function handleClose(){
  const el=panelRef.current;
  if(el&&typeof el.hidePopover==='function'){
   try{if(el.matches(':popover-open'))el.hidePopover();}catch{/* ignore */}
  }
  target?.triggerEl?.focus();
  onClose();
 }

 const ready=state.status==='ready'?state:null;
 const savedTerm=ready?ready.lookup.lemma||ready.lookup.word:target.word;
 const isSaved=ready?cards.some(c=>c.id===cardId(savedTerm,ready.lookup.contextMeaningZhHant)):false;

 return <div
  id={popoverId}
  ref={panelRef}
  {...({popover:'auto'} as Record<string,string>)}
  className="word-lookup-popover"
  role="dialog"
  aria-modal="false"
  aria-label={'單字查詢：'+target.word}
 >
  <div className="word-lookup-head">
   <div>
    <strong lang="en" className="word-lookup-term">{ready?ready.lookup.word:target.word}</strong>
    {ready?.lookup.ipa&&<span className="word-lookup-ipa" lang="en">{ready.lookup.ipa}</span>}
    {ready?.lookup.partOfSpeech&&<span className="word-lookup-pos">{ready.lookup.partOfSpeech}</span>}
   </div>
   <div className="word-lookup-head-actions">
    <button type="button" className="word-lookup-icon-btn" aria-label={'唸出 '+target.word} onClick={()=>speakWord(ready?.lookup.word||target.word)}>
     <Volume2 size={15} aria-hidden="true"/> 發音
    </button>
    <button ref={closeBtnRef} type="button" className="word-lookup-icon-btn" aria-label="關閉單字卡" onClick={handleClose}>
     <X size={15} aria-hidden="true"/>
    </button>
   </div>
  </div>
  {state.status==='loading'&&<p className="word-lookup-loading">正在解析這句裡的詞義…</p>}
  {state.status==='unavailable'&&<p className="word-lookup-note" role="status">{state.message}</p>}
  {ready&&<div className="word-lookup-body">
   {ready.lookup.lemma&&ready.lookup.lemma.toLowerCase()!==ready.lookup.word.toLowerCase()&&
    <p className="word-lookup-lemma">原形：<span lang="en">{ready.lookup.lemma}</span></p>}
   <p className="word-lookup-zh">{ready.lookup.contextMeaningZhHant}</p>
   <p className="word-lookup-en" lang="en">{ready.lookup.definitionEn}</p>
   <div className="word-lookup-foot">
    <button
     type="button"
     className="word-lookup-save"
     aria-pressed={isSaved}
     onClick={()=>onSaveCustomWord(target.article.storyId,{
      term:savedTerm,
      definitionEn:ready.lookup.definitionEn,
      meaningZhHant:ready.lookup.contextMeaningZhHant,
      example:ready.sentence,
     })}
    >
     {isSaved?<><Check size={14} aria-hidden="true"/> 已收藏在生詞本</>:<><Bookmark size={14} aria-hidden="true"/> 收藏到生詞本</>}
    </button>
   </div>
  </div>}
 </div>;
}
