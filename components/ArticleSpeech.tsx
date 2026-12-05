'use client';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import type {ArticleView} from '../lib/schemas/edition';
const subscribe=()=>()=>{};
export function useArticleSpeech(context:string){
  const supported=useSyncExternalStore(subscribe,()=>typeof window!=='undefined'&&typeof window.speechSynthesis?.speak==='function'&&typeof window.speechSynthesis?.cancel==='function'&&typeof window.SpeechSynthesisUtterance==='function',()=>false);
  const utterance=useRef<SpeechSynthesisUtterance|null>(null),[playing,setPlaying]=useState<string|null>(null),[rate,setRate]=useState(1),[message,setMessage]=useState(''),[failedStory,setFailedStory]=useState<string|null>(null);
  const stop=useCallback(()=>{if(utterance.current){utterance.current.onend=null;utterance.current.onerror=null;utterance.current=null;window.speechSynthesis.cancel();}setPlaying(null);},[]);
  useEffect(()=>{setMessage('');setFailedStory(null);return()=>stop();},[context,stop]);
  function play(article:ArticleView){
    if(!supported)return;
    if(playing===article.storyId){stop();return;}
    stop();setMessage('');
    const speech=new SpeechSynthesisUtterance(article.bodyParagraphs.join(' '));speech.lang='en-US';speech.rate=rate;
    const voice=(window.speechSynthesis.getVoices?.()??[]).find(v=>v.lang.toLowerCase()==='en-us');if(voice)speech.voice=voice;
    speech.onend=()=>{if(utterance.current===speech){utterance.current=null;setPlaying(null);}};
    speech.onerror=()=>{if(utterance.current===speech){utterance.current=null;setPlaying(null);setFailedStory(article.storyId);setMessage('瀏覽器暫時無法朗讀，請稍後再試。');}};
    utterance.current=speech;setPlaying(article.storyId);window.speechSynthesis.speak(speech);
  }
  return {supported,playing,rate,message,failedStory,play,stop,setRate:(value:number)=>{stop();setRate(value);}};
}
export function ArticleSpeech({article,speech}:{article:ArticleView;speech:ReturnType<typeof useArticleSpeech>}){
  if(!speech.supported)return null;
  return <div className="article-speech"><button type="button" onClick={()=>speech.play(article)} aria-pressed={speech.playing===article.storyId}>{speech.playing===article.storyId?'停止朗讀':'朗讀這篇'}</button><label>語速 <select aria-label={'朗讀語速 · '+article.headline} value={speech.rate} onChange={e=>speech.setRate(Number(e.target.value))}><option value={0.8}>0.8x</option><option value={1}>1.0x</option></select></label>{speech.message&&speech.failedStory===article.storyId&&<span role="status">{speech.message}</span>}</div>;
}
