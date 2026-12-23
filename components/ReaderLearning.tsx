'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import type {ArticleView} from '../lib/schemas/edition';
import type {Edition} from '../config/editions';
import type {ReactNode} from 'react';
import {cardId,categoryLabels,dueCards,recommendStories,streak,weeklySummary,type LearningState,type StorySummary} from '../lib/reader/learning';
import {publicationCadence} from '../config/publication-cadence.mjs';

export function ReadingStatus({
  state,today,complete,completionAt,currentIssue,count,remaining,continueHref,nextDate,
}:{
  state:LearningState;today:string;complete:boolean;completionAt?:string;currentIssue:boolean;count:number;remaining:number;continueHref?:string;nextDate?:string;
}){
  if(!today)return null;
  const check=streak(state.days,today);
  const dueCount=dueCards(state,today).length;
  const isRestDay=!currentIssue;
  return <section className="reading-status" aria-label="閱讀進度與複習">
    <div className="reading-status-row">
      <div className="streak-line">
        <span className="streak-marker" aria-hidden="true"/>
        <strong>連續閱讀 {check.count} 天</strong>
        <span>最佳 {check.best} 天</span>
        {check.milestone&&<span className="reading-milestone" role="status">· 達成 {check.milestone} 天里程碑！</span>}
      </div>
      <div className="reading-status-actions">
        {complete?<span className="reading-complete-inline" role="status">✓ 本期 {count} 篇已完成{nextDate?` · 下期 ${nextDate} ${publicationCadence.publishTime}`:''}</span>:
          continueHref&&<a className="continue-reading" href={continueHref}>繼續閱讀（剩 {remaining} 篇）↓</a>}
      </div>
    </div>
    {complete&&completionAt&&<time className="reading-complete-time" dateTime={completionAt}>完成於 {new Date(completionAt).toLocaleString('zh-TW')}</time>}
    {(dueCount>0||isRestDay)&&<div className="rest-day-card">
      <strong>30 秒複習挑戰</strong>
      {dueCount>0?<span>今天有 {dueCount} 個到期生詞等你翻牌。<a href="#vocab-title">立即複習 →</a></span>:
        !complete&&continueHref?<span>先把這期剩下 {remaining} 篇讀完，順手累積連續天數吧。<a href={continueHref}>繼續閱讀 →</a></span>:
        <span>這期已全部讀完！可以翻翻<a href="#vocab-title">生詞本</a>或到<Link href="/issues">出刊日曆</Link>挑一篇舊聞。</span>}
    </div>}
  </section>;
}

export function VocabularySave({article,cards,onSave}:{article:ArticleView;cards:LearningState['cards'];onSave:(storyId:string,index:number)=>void}){
  if(!article.vocabulary.length)return null;
  return <div className="vocab-save" aria-label="收藏這篇生詞">{article.vocabulary.map((v,index)=>{
    const saved=cards.some(c=>c.id===cardId(v.term,v.meaningZhHant));
    return <button key={v.term} type="button" aria-pressed={saved} aria-label={(saved?'取消收藏 ':'收藏 ')+v.term} onClick={()=>onSave(article.storyId,index)}><span lang="en">{v.term}</span> · {saved?'已收藏 ✓':'＋收藏'}</button>;
  })}</div>;
}

export function VocabularyNotebook({state,today,onBegin,onAnswer,onRemove}:{state:LearningState;today:string;onBegin:()=>void;onAnswer:(id:string,remembered:boolean)=>void;onRemove:(id:string)=>void}){
  const session=state.reviews[today],pending=session?.queue.filter(id=>!session.done.includes(id)).map(id=>state.cards.find(c=>c.id===id)).filter(c=>!!c)||[];
  const card=pending[0],due=today?dueCards(state,today):[];
  const [revealed,setRevealed]=useState<string|null>(null);
  return <section className="reader-learning-section" aria-labelledby="vocab-title"><div className="learning-heading"><h2 id="vocab-title">生詞本與今日複習</h2><span>{state.cards.length} 個收藏</span></div>
    <p className="learning-note">先想想詞義，再看答案。每天最多複習 10 個；沒輪到的會留到之後。</p>
    {!session?<div className="review-start"><p>{due.length?`今天有 ${due.length} 個到期生詞。`:'今天沒有到期生詞。新收藏從明天開始複習。'}</p><button type="button" disabled={!today||!due.length} onClick={onBegin}>開始今日複習（{Math.min(10,due.length)} 個）</button></div>:
      card?<div className="review-card" key={card.id}><p className="learning-note">今日已完成 {session.done.length} / {session.queue.length} · 第 {card.box} 格</p>
        <h3 lang="en">{card.term}</h3>{card.example&&<blockquote lang="en">{card.example}</blockquote>}
        {revealed===card.id?<><p lang="en">{card.definitionEn}</p><p>{card.definitionZh}</p><div className="review-answers"><button type="button" onClick={()=>{onAnswer(card.id,true);setRevealed(null);}}>還記得</button><button type="button" onClick={()=>{onAnswer(card.id,false);setRevealed(null);}}>再看一次</button></div></>:
          <button type="button" onClick={()=>setRevealed(card.id)}>查看詞義</button>}
        <Link className="learning-source" href={`/issues/${card.storyDate}/stories/${encodeURIComponent(card.storyId)}?edition=${card.edition}`}>回看原文 · {card.storyDate}</Link>
      </div>:<p className="review-finished" role="status">今天這組已複習完，完成 {session.done.length} 個。其他到期生詞會留到之後。</p>}
    <details className="vocab-notebook"><summary>查看收藏的生詞（{state.cards.length}）</summary>
      {state.cards.length?<ul>{[...state.cards].sort((a,b)=>b.addedAt.localeCompare(a.addedAt)).map(c=><li key={c.id}><div><strong lang="en">{c.term}</strong><span>{c.definitionZh}</span><p lang="en">{c.definitionEn}</p>{c.example&&<p className="vocab-example" lang="en">{c.example}</p>}<Link href={`/issues/${c.storyDate}/stories/${encodeURIComponent(c.storyId)}?edition=${c.edition}`}>{c.storyDate} · 原文</Link><small>第 {c.box} 格 · 下次 {c.nextReview}</small></div><button type="button" aria-label={'取消收藏 '+c.term} onClick={()=>onRemove(c.id)}>取消收藏</button></li>)}</ul>:<p>讀到想記住的詞，就按文章下方的「＋收藏」。</p>}
    </details>
  </section>;
}

export function WeeklyReading({state,today,issueDate,edition,children}:{state:LearningState;today:string;issueDate:string;edition:Edition;children?:ReactNode}){
  const [library,setLibrary]=useState<{items:StorySummary[];status:'idle'|'loading'|'ready'|'failed'}>({items:[],status:'idle'});
  const summary=today?weeklySummary(state,today):null,category=summary?.favourite;
  useEffect(()=>{
    if(!category)return;
    const controller=new AbortController();
    fetch(`/api/reader/library?before=${issueDate}&edition=${edition}`,{signal:controller.signal}).then(async response=>{
      if(!response.ok)throw Error('ARCHIVE_UNAVAILABLE');return response.json();
    }).then(data=>setLibrary({items:data.stories,status:'ready'})).catch(()=>{if(!controller.signal.aborted)setLibrary({items:[],status:'failed'});});
    return ()=>controller.abort();
  },[category,issueDate,edition]);
  if(!today||!summary)return null;
  const recommendations=recommendStories(library.items,state,today,issueDate,summary.favourite),check=streak(state.days,today);
  return <section className="reader-learning-section" aria-labelledby="weekly-title"><h2 id="weekly-title">本週回顧</h2>
    {!summary.readCount&&!summary.savedCount?<p>本週還沒開始，讀第一篇吧。</p>:<dl className="weekly-stats"><div><dt>本週已讀</dt><dd>{summary.readCount} 篇</dd></div><div><dt>本週收藏</dt><dd>{summary.savedCount} 個生詞</dd></div><div><dt>連續閱讀</dt><dd>{check.count} 天</dd></div><div><dt>最常讀的分類</dt><dd>{summary.favourite?categoryLabels[summary.favourite]:'還沒有'}</dd></div></dl>}
    {children}<p className="learning-note">依本機讀者的實際閱讀時間統計，週一重新起算；舊紀錄保留已讀標記，沒有時間的紀錄不追溯計算。</p>
    {category&&<div className="reading-recommendations"><h3>為你推薦</h3><p>你常讀 {categoryLabels[category]}，這幾篇也許喜歡。</p>{recommendations.length?<ul>{recommendations.map(s=><li key={s.issueDate+':'+s.storyId}><Link href={`/issues/${s.issueDate}/stories/${encodeURIComponent(s.storyId)}?edition=${edition}`}><span lang="en">{s.headline}</span><small>{s.issueDate}</small></Link></li>)}</ul>:
      library.status==='failed'?<p>暫時無法載入推薦，稍後再試。<Link href="/issues">瀏覽已出刊 →</Link></p>:library.status==='ready'?<p>目前沒有其他未讀的同類文章。<Link href="/issues">瀏覽已出刊 →</Link></p>:<p role="status">正在找過往故事…</p>}</div>}
  </section>;
}
