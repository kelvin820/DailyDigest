'use client';
import { useMemo, useSyncExternalStore } from 'react';
import type { EditionView } from '../schemas/edition';
import {editionKeys} from '../../config/editions';
import {journalSetting} from './account-journal';
import {answerReview,beginReview,cardId,learningKey,localDay,makeCard,makeCustomCard,parseLearning,setStoryRead,storyKey,type LearningState} from './learning';

const eventName = 'dayday-storage';
// Browser-only fallback for disabled/quota-limited localStorage. Never populated during SSR.
const fallback = new Map<string, string | null>();
let persistent = true;
export function readSetting(key: string) {
  if (typeof window === 'undefined') return null;
  if (fallback.has(key)) return fallback.get(key) || null;
  try { return window.localStorage.getItem(key); } catch { persistent = false; return null; }
}
export function writeSetting(key: string, value: string | null,remote=false) {
  if(!remote){try{journalSetting(key,readSetting(key),value);}catch{persistent=false;}}
  try {
    if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value);
    fallback.delete(key);
  } catch { fallback.set(key, value); persistent = false; }
  window.dispatchEvent(new Event(eventName));
}
export function subscribe(notify: () => void) {
  window.addEventListener('storage', notify); window.addEventListener(eventName, notify);
  return () => { window.removeEventListener('storage', notify); window.removeEventListener(eventName, notify); };
}
export function listSettings(prefix:string):[string,string|null][]{
  if(typeof window==='undefined')return [];
  const values=new Map<string,string|null>();
  try{for(let i=0;i<window.localStorage.length;i++){const key=window.localStorage.key(i);if(key?.startsWith(prefix))values.set(key,window.localStorage.getItem(key));}}catch{persistent=false;}
  for(const [key,value] of fallback)if(key.startsWith(prefix))values.set(key,value);
  return [...values.entries()].sort(([a],[b])=>a.localeCompare(b));
}

function subscribeDay(notify:()=>void){
  const timer=window.setInterval(notify,30000);
  window.addEventListener('focus',notify);document.addEventListener('visibilitychange',notify);
  return ()=>{window.clearInterval(timer);window.removeEventListener('focus',notify);document.removeEventListener('visibilitychange',notify);};
}
export function useDeviceDay(){return useSyncExternalStore(subscribeDay,()=>localDay(),()=>'');}

export function useReadingProgress(issue: EditionView, scope: string) {
  const saved = useSyncExternalStore(subscribe, () => readSetting('dd-profile:' + scope), () => null);
  const profile = !scope.startsWith('account:')&&saved && ['reader-1', 'reader-2', 'reader-3'].includes(saved) ? saved : 'reader-1';
  const keyFor=(edition:string,id:string)=>['dd',scope,profile,issue.issueDate,edition,id].join(':');
  const stateKey=learningKey(scope,profile);
  const raw=useSyncExternalStore(subscribe,()=>readSetting(stateKey),()=>null);
  const learning=useMemo(()=>parseLearning(raw),[raw]);
  const snapshot = useSyncExternalStore(subscribe, () => JSON.stringify(issue.articles
    .filter(a => editionKeys.some(e=>readSetting(keyFor(e,a.storyId))==='read')||learning.reads.some(r=>storyKey(r.issueDate,r.storyId)===storyKey(issue.issueDate,a.storyId))).map(a => a.storyId)), () => '[]');
  const read = JSON.parse(snapshot) as string[];
  const canPersist = useSyncExternalStore(subscribe, () => persistent, () => true);
  const completionKey=issue.issueDate+':'+issue.articles.map(a=>a.storyId).sort().join(',');
  function changeLearning(update:(current:LearningState)=>LearningState){
    writeSetting(stateKey,JSON.stringify(update(parseLearning(readSetting(stateKey)))));
  }
  return {
    profile, read, canPersist,learning,completionAt:learning.completions[completionKey],
    changeProfile: (profile: string) => writeSetting('dd-profile:' + scope, profile),
    toggle: (id: string) => {
      const article=issue.articles.find(a=>a.storyId===id);if(!article)return;
      const current=parseLearning(readSetting(stateKey));
      const marked=editionKeys.some(e=>readSetting(keyFor(e,id))==='read')||current.reads.some(r=>storyKey(r.issueDate,r.storyId)===storyKey(issue.issueDate,id));
      const now=new Date(),next=setStoryRead(current,issue.issueDate,article,issue.edition,!marked,now);
      if(marked)editionKeys.forEach(e=>writeSetting(keyFor(e,id),null));
      else writeSetting(keyFor(issue.edition,id),'read');
      const allRead=issue.articles.every(a=>editionKeys.some(e=>readSetting(keyFor(e,a.storyId))==='read')||next.reads.some(r=>storyKey(r.issueDate,r.storyId)===storyKey(issue.issueDate,a.storyId)));
      if(allRead)next.completions[completionKey]??=now.toISOString();else delete next.completions[completionKey];
      writeSetting(stateKey,JSON.stringify(next));
    },
    reset: () => {
      issue.articles.forEach(a=>editionKeys.forEach(e=>writeSetting(keyFor(e,a.storyId),null)));
      changeLearning(state=>{const ids=new Set(issue.articles.map(a=>a.storyId));delete state.completions[completionKey];return {...state,reads:state.reads.filter(r=>r.issueDate!==issue.issueDate||!ids.has(r.storyId))};});
    },
    saveWord:(storyId:string,index:number)=>{
      const article=issue.articles.find(a=>a.storyId===storyId);if(!article?.vocabulary[index])return;
      const v=article.vocabulary[index],id=cardId(v.term,v.meaningZhHant);
      changeLearning(state=>({...state,cards:state.cards.some(c=>c.id===id)?state.cards.filter(c=>c.id!==id):[...state.cards,makeCard(article,issue.issueDate,issue.edition,index,new Date())]}));
    },
    saveCustomWord:(storyId:string,item:{term:string;definitionEn:string;meaningZhHant:string;example?:string})=>{
      const article=issue.articles.find(a=>a.storyId===storyId);if(!article||!item.term.trim()||!item.meaningZhHant.trim())return;
      const id=cardId(item.term,item.meaningZhHant);
      changeLearning(state=>({...state,cards:state.cards.some(c=>c.id===id)?state.cards.filter(c=>c.id!==id):[...state.cards,makeCustomCard(article,issue.issueDate,issue.edition,item,new Date())]}));
    },
    removeWord:(id:string)=>changeLearning(state=>({...state,cards:state.cards.filter(c=>c.id!==id)})),
    beginReview:()=>changeLearning(state=>beginReview(state,localDay())),
    answerReview:(id:string,remembered:boolean)=>changeLearning(state=>answerReview(state,id,remembered,localDay())),
  };
}
