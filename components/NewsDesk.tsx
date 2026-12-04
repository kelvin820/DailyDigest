'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {editorialFetch} from './EditorGate';
import type {NewsSettings,NewsRound,NewsPlan,NewsCategory} from '../lib/editorial/news-config';
const roleLabels={current:'值得知道的當日新聞',discovery:'驚喜發現、動物或發明',life:'人物、文化或生活',wildcard:'自由選題'};
type Board={settings:NewsSettings;round:NewsRound|null;plan:NewsPlan|null;published:boolean;progress:{id:string;status:string;error:string|null;facts:number;articles:number;imagesDone:number;imagesFailed:number;pdfs:number;lastEvent?:string}|null;sources:{id:string;name:string;categories:readonly string[]}[];topics:Record<NewsCategory,string>};
export function NewsDesk({today}:{today:string}){
 const router=useRouter(),[board,setBoard]=useState<Board|null>(null),[settings,setSettings]=useState<NewsSettings|null>(null),[ids,setIds]=useState<string[]>([]),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState('');
 const autoRefresh=useRef(false),refreshId=useRef(crypto.randomUUID());
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [previewRound,setPreviewRound]=useState<NewsRound|null>(null);
 const locked=!!board?.plan?.lockedAt&&!board.published;
 const request=useCallback((body:unknown)=>editorialFetch('/api/editorial/news',{method:'POST',body:JSON.stringify(body)}),[]);
 const load=useCallback(async()=>{const d=await editorialFetch('/api/editorial/news?date='+today) as Board;setBoard(d);setSettings(d.settings);setIds(d.plan?.selectedIds??[]);return d;},[today]);
 const refresh=useCallback(async(current:NewsSettings,id:string)=>{
  setBusy('正在更新來源與整理 shortlist…');setError('');setMessage('');
  try{await request({action:'settings',settings:current});const d=await request({action:'refresh',issueDate:today,id});await load();if(d.round.status!=='ready')setMessage('正在整理候選故事，請稍後更新。');}
  catch(e){setError((e as Error).message);}finally{setBusy('');}
 },[request,today,load]);
 useEffect(()=>{let active=true;load().then(d=>{if(active&&!autoRefresh.current&&(!d.round||Date.now()-Date.parse(d.round.createdAt)>30*60000)&&!d.plan?.jobId&&d.plan?.selectedIds.length!==4){autoRefresh.current=true;void refresh(d.settings,refreshId.current);}}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[load,refresh]);
 useEffect(()=>{if(!locked)return;let active=true;const timer=setInterval(()=>{editorialFetch('/api/editorial/news?date='+today).then(d=>{if(active)setBoard(d as Board);}).catch(()=>{});},10000);return()=>{active=false;clearInterval(timer);};},[locked,today]);
 async function choose(next:string[],by:'manual'|'llm'='manual'){
  if(!board?.round)return;setBusy('正在儲存選題…');setError('');
  try{const d=await request({action:'select',issueDate:today,roundId:board.round.id,ids:next,by});setIds(next);setBoard({...board,plan:d.plan});setMessage(next.length===4?'四篇選題已儲存，可立即生成。':'選擇已儲存；未選滿四篇時，排程由 LLM 自動選題。');}catch(e){setError((e as Error).message);}finally{setBusy('');}
 }
 async function generate(){if(!board?.round||!settings)return;setBusy('正在建立背景生成工作…');setError('');try{const d=await request({action:'generate',issueDate:today,roundId:board.round.id,ids,direction:settings.direction,id:crypto.randomUUID()});router.push('/editor/jobs/'+d.id);}catch(e){setError((e as Error).message);setBusy('');}}
 async function replace(id:string){
  if(!board?.round)return;setBusy('正在替換這一篇，保留其他選題…');setError('');
  try{const d=await request({action:'replace',issueDate:today,roundId:board.round.id,id,reason:reasons[id]||'這篇不夠吸引人'});setIds(d.plan.selectedIds);setBoard({...board,plan:d.plan});setMessage('已換成候選故事，其他選題保持原樣；沒有重新寫稿或生圖。');}
  catch(e){setError((e as Error).message);}finally{setBusy('');}
 }
 async function preview(){setBusy('正在讀正文，試排新版四篇組合…');setError('');try{const d=await request({action:'preview',issueDate:today,id:crypto.randomUUID()});setPreviewRound(d.round);setMessage('這是選題預覽，不會改動今日選題、寫稿或生圖。');}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 async function save(){if(!settings)return;setBusy('正在儲存設定…');setError('');try{await request({action:'settings',settings});setMessage('Pool 與自動出刊設定已儲存。新的時間自下一次排程生效。');}catch(e){setError((e as Error).message);}finally{setBusy('');}}
 if(!board||!settings)return <section className="news-desk"><h2>即時選題室</h2><p role="status">正在讀取來源 pool…</p>{error&&<p role="alert">{error}</p>}</section>;
 const round=previewRound||board.round,readOnly=locked||!!previewRound,displayIds=previewRound?previewRound.recommendedIds:ids;
 return <section className="news-desk"><div className="news-heading"><div><p className="eyebrow">LIVE STORY POOL</p><h2>今日選題 shortlist</h2></div><span>{today} · {previewRound?'預覽推薦':'已選'} {displayIds.length} / 4</span></div>
  <p>先讀候選正文、核對故事亮點，再整理 8–10 篇供你選擇。每天推薦一篇值得知道的新訊、一篇驚喜發現、一篇人物生活故事，再加一篇自由選題；你也可以手選不同搭配。</p>
  <div className="news-actions"><button disabled={!!busy} onClick={()=>void preview()}>試看新版選題（不改今天）</button>{previewRound&&<button disabled={!!busy} onClick={()=>{setPreviewRound(null);setMessage('已返回今日正式選題。');}}>返回今日選題</button>}</div>
  {previewRound&&<p role="status">目前顯示選題預覽；今日已儲存的選題與製作工作保持原樣。</p>}
  {round?.recommendations&&<section className="news-mix" aria-label="今日四篇建議搭配"><h3>今日四篇建議搭配</h3><ol>{round.recommendations.map(r=><li key={r.role}><span>{roleLabels[r.role]}</span><a href={'#candidate-'+r.id}>{round.candidates.find(c=>c.id===r.id)?.titleZh}</a>{r.fallback&&<small>優質候補</small>}</li>)}</ol></section>}
  <details className="news-pool" open={!round}><summary>來源與題材 pool</summary><fieldset disabled={!!busy}><legend>新聞與故事來源</legend><div className="news-options">{board.sources.map(s=><label key={s.id}><input type="checkbox" checked={settings.sourceIds.includes(s.id)} onChange={e=>setSettings({...settings,sourceIds:e.target.checked?[...settings.sourceIds,s.id]:settings.sourceIds.filter(id=>id!==s.id)})}/>{s.name}</label>)}</div></fieldset>
   <fieldset disabled={!!busy}><legend>想看的題材</legend><div className="news-options">{Object.entries(board.topics).map(([id,name])=><label key={id}><input type="checkbox" checked={settings.topicIds.includes(id as NewsCategory)} onChange={e=>setSettings({...settings,topicIds:e.target.checked?[...settings.topicIds,id as NewsCategory]:settings.topicIds.filter(x=>x!==id)})}/>{name}</label>)}</div></fieldset></details>
  <div className="news-schedule"><label><input type="checkbox" checked={settings.autoEnabled} disabled={!!busy} onChange={e=>setSettings({...settings,autoEnabled:e.target.checked})}/>無人操作時，自動選題並出刊</label><label>選題截止（台北）<input aria-label="選題截止時間" type="time" value={settings.selectionTime||'09:00'} disabled={!!busy} onChange={e=>setSettings({...settings,selectionTime:e.target.value})}/></label><label>出刊時間（台北）<input aria-label="自動出刊時間" type="time" min="02:00" value={settings.publishTime} disabled={!!busy} onChange={e=>setSettings({...settings,publishTime:e.target.value})}/></label><button onClick={save} disabled={!!busy||!settings.sourceIds.length||!settings.topicIds.length}>儲存 pool 與排程</button><p>{settings.selectionTime||'09:00'} 前可選四篇；未選滿時，系統在截止時間更新最新來源並由 LLM 選題。全部 AI 配圖、文章複核及 PDF 通過後，於 {settings.publishTime} 發布；關閉網頁仍會繼續。</p></div>
  {board.progress&&<aside className="news-schedule" role="status"><strong>{board.published?'本期已發布':board.progress.status==='needs_attention'?'本期暫停，保留既有工作':locked?'本期已開始製作，四篇選題暫時鎖定':'本期製作進度'}</strong><p>來源 {board.progress.facts}/4 · 文章 {board.progress.articles}/12 · AI 配圖 {board.progress.imagesDone}/12 · PDF {board.progress.pdfs}/6</p>{board.progress.imagesFailed>0&&<p>{board.progress.imagesFailed} 張 AI 配圖尚未完成；正式刊不會用分類圖示替代放行。</p>}<p>{board.progress.error||board.progress.lastEvent}</p></aside>}
  <label className="news-direction">選題與寫稿方向<textarea rows={2} maxLength={1200} value={settings.direction} disabled={!!busy} onChange={e=>setSettings({...settings,direction:e.target.value})}/></label>
  <div className="news-actions"><button onClick={()=>void refresh(settings,crypto.randomUUID())} disabled={!!busy||readOnly||!settings.sourceIds.length||!settings.topicIds.length}>更新 shortlist</button><button onClick={()=>void choose(round?.recommendedIds??[],'llm')} disabled={!!busy||readOnly||round?.recommendedIds.length!==4}>LLM 幫我選四篇</button><button className="news-primary" onClick={generate} disabled={!!busy||readOnly||ids.length!==4}>以這四篇生成三種程度</button></div>
  {round&&<p className="news-updated">更新於 {new Date(round.createdAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})} · {round.candidates.length} 篇候選 · {round.selectionVersion==='body-mix-v2'?'正文已讀與亮點核對':'舊版 RSS 選題'}{round.failures.length>0&&' · 部分來源或故事未通過核對'}</p>}
  {round?.warnings?.map((warning,i)=><p className="news-warning" key={i}>{warning}</p>)}
  {ids.length===4&&!readOnly&&<p>四篇已儲存。可用「換一篇」保留其他三篇，或取消勾選後自行換題。</p>}
  <div className="news-shortlist">{round?.candidates.map((c,i)=><article key={c.id} id={'candidate-'+c.id} className={'news-story'+(displayIds.includes(c.id)?' selected':'')}><input id={'select-'+c.id} aria-label={'選擇 '+(c.titleZh||c.title)} type="checkbox" checked={displayIds.includes(c.id)} disabled={!!busy||readOnly||ids.length===4&&!ids.includes(c.id)} onChange={e=>void choose(e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id))}/><div><div className="news-story-meta">{String(i+1).padStart(2,'0')} · {board.topics[c.category]} · {c.publisher}</div><h3><label htmlFor={'select-'+c.id}>{c.titleZh||c.title}</label></h3><p>{c.summaryZh}</p>{c.angle?<><p className="news-reason"><b>值得讀的細節：</b>{c.angle.hookZh}</p><p><b>讀完會知道：</b>{c.angle.takeawayZh}</p><details><summary>原標題、依據與編輯評分</summary><p>{c.title}</p><blockquote lang="en">{c.angle.evidenceQuote}</blockquote><p className="news-story-meta">驚喜 {c.angle.ratings.surprise}/5 · 生活關聯 {c.angle.ratings.relevance}/5 · 重要性 {c.angle.ratings.importance}/5 · 故事完整度 {c.angle.ratings.story}/5</p><small>分數是編輯判斷，並非客觀測量。</small></details></>:<p className="news-reason">{c.whyZh}</p>}<small>{new Date(c.publishedAt).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})} · <a href={c.url} target="_blank" rel="noopener noreferrer">閱讀來源 ↗</a>{round.recommendedIds.includes(c.id)&&' · LLM 推薦'}</small>{ids.includes(c.id)&&!readOnly&&<div className="news-replace"><label>換題原因<select aria-label={'換題原因 '+(c.titleZh||c.title)} value={reasons[c.id]||'這篇不夠吸引人'} disabled={!!busy} onChange={e=>setReasons({...reasons,[c.id]:e.target.value})}>{['這篇不夠吸引人','太制式或像公告','太艱深','最近讀過類似題目','離生活太遠'].map(reason=><option key={reason}>{reason}</option>)}</select></label><button disabled={!!busy} onClick={()=>void replace(c.id)}>換一篇</button></div>}</div></article>)}</div>
  {board.plan?.jobId&&<p><Link href={'/editor/jobs/'+board.plan.jobId}>查看本期生成工作 →</Link></p>}
  {board.plan?.error&&<p role="alert">自動出刊需要處理：{board.plan.error}</p>}{busy&&<p role="status">{busy}</p>}{message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}
 </section>;
}
