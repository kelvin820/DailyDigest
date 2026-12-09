'use client';
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {ArrowUpRight,Check,BookOpen} from 'lucide-react';
import {editions,editionKeys,type Edition} from '../config/editions';
import type {EditionView} from '../lib/schemas/edition';
import {useReadingProgress,useDeviceDay,readSetting,writeSetting} from '../lib/reader/storage';
import {ArticleContent} from './Article';
import {BrandLogo} from './BrandLogo';
import {ReadingStatus,VocabularyNotebook,VocabularySave,WeeklyReading} from './ReaderLearning';
import {ReadingQuiz,useReadingQuizzes,WeeklyQuizScore} from './ReadingQuiz';
import {ArticleSpeech,useArticleSpeech} from './ArticleSpeech';
import {ArticleShare,CompletionShare} from './ArticleShare';
import {streak} from '../lib/reader/learning';
import {AccountSync} from './AccountSync';
import {SiteFooter} from './SiteFooter';
import {nextPublicationDate,nextPublicationAfter} from '../config/publication-cadence.mjs';
import {ArticleTranslation} from './ArticleTranslation';
import {PdfDownloads} from './PdfDownloads';

export function Reader({issue,scope,currentDate,storyId}:{issue:EditionView;scope:string;currentDate:string;storyId?:string}){
  const router=useRouter(),progress=useReadingProgress(issue,scope),today=useDeviceDay();
  const {profile,read,toggle,reset,canPersist,learning,completionAt}=progress;
  const quizzes=useReadingQuizzes(issue),speech=useArticleSpeech(issue.issueDate+':'+issue.edition+':'+(storyId??'')+':'+profile);
  const conf=editions[issue.edition],count=issue.articles.length,cn=count===4?'四':'八';
  const planned=nextPublicationDate(currentDate),nextDate=planned<=issue.issueDate?nextPublicationAfter(issue.issueDate):planned;
  const firstUnread=issue.articles.find(a=>!read.includes(a.storyId));
  const continueHref=firstUnread?(storyId?`/issues/${issue.issueDate}?edition=${issue.edition}`:'')+'#story-'+encodeURIComponent(firstUnread.storyId):undefined;
  useEffect(()=>{
    if(new URLSearchParams(window.location.search).has('edition'))return;
    const preferred=readSetting('dd-edition:'+scope);
    if(preferred&&editionKeys.includes(preferred as Edition)&&preferred!==issue.edition)
      router.replace('/issues/'+issue.issueDate+(storyId?'/stories/'+storyId:'')+'?edition='+preferred);
  },[scope,issue.issueDate,issue.edition,storyId,router]);
  function changeEdition(e:Edition){
    speech.stop();
    writeSetting('dd-edition:'+scope,e);
    router.push('/issues/'+issue.issueDate+(storyId?'/stories/'+storyId:'')+'?edition='+e);
  }
  return <main className={'newspaper '+issue.edition} style={{'--paper':conf.paper,'--accent':conf.accent} as React.CSSProperties}>
    <div className="utility"><Link href="/" className="brand-home" aria-label="Daily Digest by DayDay 首頁"><BrandLogo/></Link>
      <nav aria-label="讀者導覽"><Link href="/issues">出刊日曆</Link><Link href="/account">{scope.startsWith('account:')?'我的帳號':'閱讀紀錄'}</Link><Link href="/about">關於</Link></nav>
    </div>
    <header className="masthead"><div className="masthead-top"><span>THE WORLD, A LITTLE EVERY DAY.</span><span>{issue.isDemo?'SAMPLE ISSUE':issue.reviewCopy?'PREVIEW EDITION':'TRIAL EDITION'}</span></div>
      <h1>{issue.edition==='senior'?'DAILY DIGEST':<span className="masthead-wordmark">DAILY DIGEST</span>}</h1>
      <div className="dateline"><span>{issue.issueDate} · TAIPEI</span><span>{count===4?'Four':'Eight'} stories. Every three days. Your level.</span><span>EDITION / {conf.name.toUpperCase()}</span></div>
    </header>
    {issue.isDemo?<div className="notice"><b>虛構樣刊</b> 故事為虛構內容。</div>:issue.reviewCopy?<div className="notice"><b>試閱刊</b> 本期尚未正式發布。</div>:<div className="notice"><b>試營業 · 每三天一期</b><span>本期 {issue.issueDate} · 下一期預計 {nextDate} 中午 12:00（台北時間）</span></div>}
    <section className="reading-tools" aria-label="閱讀設定"><div className="edition-picker">{editionKeys.map(e=><button key={e} aria-pressed={issue.edition===e} onClick={()=>changeEdition(e)}><span>{editions[e].label}</span><small>{e===issue.edition?issue.targetCefr:editions[e].cefr}</small></button>)}</div>
      <PdfDownloads date={issue.issueDate} edition={issue.edition} preview={!!issue.reviewCopy||issue.isDemo}/>
    </section>
    <AccountSync scope={scope} view={issue.reviewCopy||issue.isDemo?undefined:{issueDate:issue.issueDate,edition:issue.edition,storyId:storyId??null}}/>
    <div className="progress-row"><span>{scope.startsWith('account:')?'帳號讀者':'本機讀者'}</span><span><BookOpen size={15}/> 已讀 {read.length} / {count}</span><progress max={count} value={read.length} aria-label="已讀篇數"/><button onClick={reset}>重置</button></div>
    <ReadingStatus state={learning} today={today} complete={read.length===count} completionAt={completionAt} currentIssue={issue.issueDate===today} count={count} remaining={count-read.length} continueHref={continueHref}/>
    {today===issue.issueDate&&read.length===count&&!issue.reviewCopy&&!issue.isDemo&&<CompletionShare date={issue.issueDate} edition={issue.edition} count={count} streak={streak(learning.days,today).count}/>}
    {storyId&&<Link className="back" href={'/issues/'+issue.issueDate+'?edition='+issue.edition}>← 返回本期{cn}則</Link>}
    <section className={storyId?'story-detail':'article-grid'}>{issue.articles.filter(a=>!storyId||a.storyId===storyId).map((a,index)=><article className="article" id={'story-'+a.storyId} key={a.storyId}>
      <ArticleSpeech article={a} speech={speech}/><ArticleContent article={a} issueDate={!issue.reviewCopy&&!issue.isDemo?issue.issueDate:undefined} imagePriority={index===0}/><VocabularySave article={a} cards={learning.cards} onSave={progress.saveWord}/>
      {!issue.reviewCopy&&!issue.isDemo&&<ArticleTranslation key={issue.issueDate+':'+issue.revision+':'+issue.edition+':'+a.storyId} date={issue.issueDate} edition={issue.edition} storyId={a.storyId}/>}
      {quizzes[a.storyId]&&<ReadingQuiz quiz={quizzes[a.storyId]} scope={scope} profile={profile} date={issue.issueDate} storyId={a.storyId} edition={issue.edition}/>}
      {!issue.reviewCopy&&!issue.isDemo&&<ArticleShare key={issue.edition+':'+a.storyId} article={a} date={issue.issueDate} edition={issue.edition}/>}
      <div className="article-actions"><Link href={'/issues/'+issue.issueDate+'/stories/'+a.storyId+'?edition='+issue.edition}>放大閱讀 <ArrowUpRight size={14}/></Link><button aria-pressed={read.includes(a.storyId)} onClick={()=>toggle(a.storyId)}>{read.includes(a.storyId)?<><Check size={15}/> 已讀完</>:'讀完了 ○'}</button></div>
    </article>)}</section>
    <div className="end-note"><span>✦</span><h2>{read.length===count?'今天的'+cn+'則，讀完了！':'A little reading. A wider world.'}</h2><p>{read.length===count?'辛苦了，留一點好奇心給明天。':'每天一點英文，認識更大的世界。'}</p></div>
    <VocabularyNotebook key={scope+':'+profile} state={learning} today={today} onBegin={progress.beginReview} onAnswer={progress.answerReview} onRemove={progress.removeWord}/>
    <WeeklyReading state={learning} today={today} issueDate={issue.issueDate} edition={issue.edition}><WeeklyQuizScore scope={scope} profile={profile} today={today}/></WeeklyReading>
    <SiteFooter>{canPersist?(scope.startsWith('account:')?'閱讀紀錄在此裝置暫存，連線後同步到帳號':'閱讀紀錄儲存在此瀏覽器'):'瀏覽器未允許儲存，重整後可能清除閱讀紀錄'}</SiteFooter>
  </main>;
}
