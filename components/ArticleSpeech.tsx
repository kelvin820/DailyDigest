'use client';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {Pause,Play,Square,Volume2} from 'lucide-react';
import type {Edition} from '../config/editions';
import type {ArticleView} from '../lib/schemas/edition';
import {sentences} from '../lib/content/core.mjs';

const subscribe=()=>()=>{};
const SPEEDS=[0.75,0.9,1,1.15] as const;

function formatTime(seconds:number){
 if(!Number.isFinite(seconds)||seconds<0)return '0:00';
 const total=Math.floor(seconds),mins=Math.floor(total/60),secs=total%60;
 return `${mins}:${String(secs).padStart(2,'0')}`;
}

export function useArticleSpeech(context:string,options:{issueDate?:string;edition?:Edition;allowAiAudio?:boolean}={}){
 const browserSupported=useSyncExternalStore(
  subscribe,
  ()=>typeof window!=='undefined'&&typeof window.speechSynthesis?.speak==='function'&&typeof window.speechSynthesis?.cancel==='function'&&typeof window.SpeechSynthesisUtterance==='function',
  ()=>false,
 );
 const aiEnabled=Boolean(options.allowAiAudio&&options.issueDate&&options.edition);
 const supported=browserSupported||aiEnabled;

 const utteranceRef=useRef<SpeechSynthesisUtterance|null>(null);
 const audioRef=useRef<HTMLAudioElement|null>(null);
 const audioCacheRef=useRef<Map<string,string>>(new Map());
 const abortRef=useRef<AbortController|null>(null);
 const speechRunRef=useRef(0);

 const [playing,setPlaying]=useState<string|null>(null);
 const [paused,setPaused]=useState(false);
 const [loadingStory,setLoadingStory]=useState<string|null>(null);
 const [engine,setEngine]=useState<'ai'|'browser'|null>(null);
 const [rate,setRateState]=useState<number>(1);
 const [message,setMessage]=useState('');
 const [failedStory,setFailedStory]=useState<string|null>(null);
 const [activeSentence,setActiveSentence]=useState<{storyId:string;index:number}|null>(null);
 const [currentTime,setCurrentTime]=useState(0);
 const [duration,setDuration]=useState(0);

 const stop=useCallback(()=>{
  speechRunRef.current++;
  abortRef.current?.abort();
  abortRef.current=null;
  if(utteranceRef.current){
   utteranceRef.current.onend=null;
   utteranceRef.current.onerror=null;
   utteranceRef.current=null;
   try{window.speechSynthesis.cancel();}catch{/* ignore */}
  }
  if(audioRef.current){
   audioRef.current.pause();
   audioRef.current.onended=null;
   audioRef.current.onerror=null;
   audioRef.current.ontimeupdate=null;
   audioRef.current.onloadedmetadata=null;
   audioRef.current=null;
  }
  setPlaying(null);
  setPaused(false);
  setLoadingStory(null);
  setEngine(null);
  setActiveSentence(null);
  setCurrentTime(0);
  setDuration(0);
 },[]);

 useEffect(()=>{
  setMessage('');
  setFailedStory(null);
  const cache=audioCacheRef.current;
  return()=>{
   stop();
   for(const url of cache.values())URL.revokeObjectURL(url);
   cache.clear();
  };
 },[context,stop]);

 const playBrowser=useCallback((article:ArticleView,playbackRate:number)=>{
  if(!browserSupported){
   setFailedStory(article.storyId);
   setMessage('此瀏覽器不支援語音朗讀。');
   return;
  }
  const runId=++speechRunRef.current;
  const parts=sentences(article.bodyParagraphs.join(' ')) as string[];
  const queue=parts.length?parts:[article.bodyParagraphs.join(' ')];
  const voices=window.speechSynthesis.getVoices?.()??[];
  const preferredVoice=voices.find(v=>v.lang.toLowerCase()==='en-us'&&/natural|neural|google|samantha|aria/i.test(v.name))
   ??voices.find(v=>v.lang.toLowerCase()==='en-us')
   ??voices.find(v=>v.lang.toLowerCase().startsWith('en'));

  setPlaying(article.storyId);
  setPaused(false);
  setEngine('browser');

  const speakAt=(index:number)=>{
   if(speechRunRef.current!==runId)return;
   if(index>=queue.length){
    utteranceRef.current=null;
    setPlaying(null);
    setPaused(false);
    setEngine(null);
    setActiveSentence(null);
    return;
   }
   setActiveSentence({storyId:article.storyId,index});
   const u=new SpeechSynthesisUtterance(queue[index]);
   u.lang='en-US';
   u.rate=playbackRate;
   if(preferredVoice)u.voice=preferredVoice;
   u.onend=()=>{if(speechRunRef.current===runId)speakAt(index+1);};
   u.onerror=(ev)=>{
    if(speechRunRef.current!==runId)return;
    if(ev.error==='interrupted'||ev.error==='canceled')return;
    utteranceRef.current=null;
    setPlaying(null);
    setPaused(false);
    setEngine(null);
    setActiveSentence(null);
    setFailedStory(article.storyId);
    setMessage('瀏覽器暫時無法朗讀，請稍後再試。');
   };
   utteranceRef.current=u;
   window.speechSynthesis.speak(u);
  };
  speakAt(0);
 },[browserSupported]);

 const fetchAiAudioUrl=useCallback(async(storyId:string,signal:AbortSignal)=>{
  const cacheKey=`${options.issueDate}:${options.edition}:${storyId}`;
  const cached=audioCacheRef.current.get(cacheKey);
  if(cached)return cached;
  const endpoint=`/api/issues/${encodeURIComponent(options.issueDate!)}/audio?edition=${encodeURIComponent(options.edition!)}&storyId=${encodeURIComponent(storyId)}`;
  for(let attempt=0;attempt<4;attempt++){
   const res=await fetch(endpoint,{signal});
   if(res.status===202&&attempt<3){
    await new Promise<void>((resolve,reject)=>{
     const timer=window.setTimeout(resolve,1500);
     signal.addEventListener('abort',()=>{window.clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));},{once:true});
    });
    continue;
   }
   if(!res.ok||!res.headers.get('content-type')?.startsWith('audio/'))return null;
   const blob=await res.blob();
   if(!blob.size)return null;
   const objectUrl=URL.createObjectURL(blob);
   audioCacheRef.current.set(cacheKey,objectUrl);
   return objectUrl;
  }
  return null;
 },[options.edition,options.issueDate]);

 const play=useCallback(async(article:ArticleView)=>{
  if(!supported)return;
  if(playing===article.storyId){
   // Toggle pause/resume on active story.
   if(engine==='ai'&&audioRef.current){
    if(paused){try{await audioRef.current.play();setPaused(false);}catch{stop();}}
    else{audioRef.current.pause();setPaused(true);}
    return;
   }
   if(engine==='browser'&&typeof window.speechSynthesis?.pause==='function'){
    if(paused){window.speechSynthesis.resume();setPaused(false);}
    else{window.speechSynthesis.pause();setPaused(true);}
    return;
   }
   stop();
   return;
  }
  stop();
  setMessage('');
  setFailedStory(null);

  if(aiEnabled){
   const controller=new AbortController();
   abortRef.current=controller;
   setLoadingStory(article.storyId);
   try{
    const objectUrl=await fetchAiAudioUrl(article.storyId,controller.signal);
    if(controller.signal.aborted)return;
    setLoadingStory(null);
    if(objectUrl){
     const audio=new Audio(objectUrl);
     audio.preload='auto';
     audio.playbackRate=rate;
     audio.onloadedmetadata=()=>setDuration(Number.isFinite(audio.duration)?audio.duration:0);
     audio.ontimeupdate=()=>setCurrentTime(audio.currentTime);
     audio.onended=()=>{
      if(audioRef.current===audio){
       audioRef.current=null;
       setPlaying(null);
       setPaused(false);
       setEngine(null);
       setCurrentTime(0);
      }
     };
     audio.onerror=()=>{
      if(audioRef.current===audio){
       audioRef.current=null;
       playBrowser(article,rate);
      }
     };
     audioRef.current=audio;
     setPlaying(article.storyId);
     setPaused(false);
     setEngine('ai');
     await audio.play();
     return;
    }
   }catch(err){
    if(err instanceof DOMException&&err.name==='AbortError')return;
    setLoadingStory(null);
   }
  }
  playBrowser(article,rate);
 },[aiEnabled,engine,fetchAiAudioUrl,paused,playBrowser,playing,rate,stop,supported]);

 const seek=useCallback((seconds:number)=>{
  if(audioRef.current&&Number.isFinite(seconds)){
   audioRef.current.currentTime=Math.max(0,Math.min(duration||seconds,seconds));
   setCurrentTime(audioRef.current.currentTime);
  }
 },[duration]);

 const setRate=useCallback((value:number)=>{
  setRateState(value);
  if(engine==='ai'&&audioRef.current){
   audioRef.current.playbackRate=value;
  }else if(engine==='browser'){
   stop();
  }
 },[engine,stop]);

 return {supported,playing,paused,loadingStory,engine,rate,message,failedStory,activeSentence,currentTime,duration,play,stop,seek,setRate};
}

export function ArticleSpeech({article,speech}:{article:ArticleView;speech:ReturnType<typeof useArticleSpeech>}){
 if(!speech.supported)return null;
 const isActive=speech.playing===article.storyId;
 const isLoading=speech.loadingStory===article.storyId;
 const showScrubber=isActive&&speech.engine==='ai'&&speech.duration>0;
 return <div className="article-speech" role="group" aria-label={'朗讀控制 · '+article.headline}>
  <button type="button" className="speech-primary" onClick={()=>void speech.play(article)} aria-pressed={isActive&&!speech.paused} disabled={isLoading}>
   {isLoading?'準備語音…':isActive?(speech.paused?<><Play size={13} aria-hidden="true"/> 繼續</>:<><Pause size={13} aria-hidden="true"/> 暫停</>):<><Volume2 size={13} aria-hidden="true"/> 聽文章</>}
  </button>
  {isActive&&<button type="button" className="speech-stop" aria-label={'停止朗讀 · '+article.headline} onClick={speech.stop}><Square size={11} aria-hidden="true"/> 停止</button>}
  <label className="speech-rate">語速
   <select aria-label={'朗讀語速 · '+article.headline} value={speech.rate} onChange={e=>speech.setRate(Number(e.target.value))}>
    {SPEEDS.map(v=><option key={v} value={v}>{v.toFixed(v===1?1:2).replace(/0$/,'')}x</option>)}
   </select>
  </label>
  {isActive&&speech.engine==='ai'&&<span className="speech-badge">AI 自然語音</span>}
  {isActive&&speech.engine==='browser'&&<span className="speech-badge">逐句跟讀</span>}
  {showScrubber&&<div className="speech-scrubber">
   <input type="range" min={0} max={speech.duration} step={0.2} value={Math.min(speech.currentTime,speech.duration)} aria-label={'朗讀進度 · '+article.headline} onChange={e=>speech.seek(Number(e.target.value))}/>
   <span>{formatTime(speech.currentTime)} / {formatTime(speech.duration)}</span>
  </div>}
  {speech.message&&speech.failedStory===article.storyId&&<span role="status">{speech.message}</span>}
 </div>;
}
