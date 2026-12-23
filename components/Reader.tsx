'use client';
import {useCallback,useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import Link from 'next/link';
import {ArrowUpRight,Check,BookOpen,RotateCcw} from 'lucide-react';
import {editions,editionKeys,type Edition} from '../config/editions';
import type {EditionView,ArticleView} from '../lib/schemas/edition';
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
import {nextPublicationDate,nextPublicationAfter,publicationCadence,formatPublishTimeZh} from '../config/publication-cadence.mjs';
import {ArticleTranslation} from './ArticleTranslation';
import {PdfDownloads} from './PdfDownloads';
import {WordLookupPopover,type SelectedWordTarget} from './WordLookupPopover';
import type {ArticleGlossaryMap} from '../lib/reader/word-glossary';
import {LevelCompare} from './LevelCompare';

export function Reader({issue,scope,currentDate,storyId}:{issue:EditionView;scope:string;currentDate:string;storyId?:string}){
  const router=useRouter(),progress=useReadingProgress(issue,scope),today=useDeviceDay();
  const {profile,read,toggle,reset,canPersist,learning,completionAt}=progress;
  const isPublished=!issue.reviewCopy&&!issue.isDemo;
  const quizzes=useReadingQuizzes(issue);
  const speech=useArticleSpeech(issue.issueDate+':'+issue.edition+':'+(storyId??'')+':'+profile,{
    issueDate:issue.issueDate,
    edition:issue.edition,
    allowAiAudio:isPublished,
  });
  const [selectedWord,setSelectedWord]=useState<SelectedWordTarget|null>(null);
  const [preloadedGlossary,setPreloadedGlossary]=useState<Record<string,ArticleGlossaryMap>>({});
  useEffect(()=>{
    if(!isPublished)return;
    const controller=new AbortController();
    setPreloadedGlossary({});
    fetch(`/api/issues/${encodeURIComponent(issue.issueDate)}/glossary?edition=${encodeURIComponent(issue.edition)}`,{signal:controller.signal})
      .then(r=>r.ok?r.json():null)
      .then((data:{articles?:Record<string,ArticleGlossaryMap>}|null)=>{
        if(data?.articles&&!controller.signal.aborted)setPreloadedGlossary(data.articles);
      })
      .catch(()=>{/* fallback seamlessly to on-demand word lookup */});
    return()=>controller.abort();
  },[isPublished,issue.issueDate,issue.edition]);
  const conf=editions[issue.edition],count=issue.articles.length,cn=count===4?'四':'八';
  const planned=nextPublicationDate(currentDate),nextDate=planned<=issue.issueDate?nextPublicationAfter(issue.issueDate):planned;
  const firstUnread=issue.articles.find(a=>!read.includes(a.storyId));
  const continueHref=firstUnread?(storyId?`/issues/${issue.issueDate}?edition=${issue.edition}`:'')+'#story-'+encodeURIComponent(firstUnread.storyId):undefined;
  const currentStreak=today?streak(learning.days,today).count:0;

  useEffect(()=>{
    if(new URLSearchParams(window.location.search).has('edition'))return;
    const preferred=readSetting('dd-edition:'+scope);
    if(preferred&&editionKeys.includes(preferred as Edition)&&preferred!==issue.edition)
      router.replace('/issues/'+issue.issueDate+(storyId?'/stories/'+storyId:'')+'?edition='+preferred);
  },[scope,issue.issueDate,issue.edition,storyId,router]);

  function changeEdition(e:Edition){
    speech.stop();
    setSelectedWord(null);
    writeSetting('dd-edition:'+scope,e);
    router.push('/issues/'+issue.issueDate+(storyId?'/stories/'+storyId:'')+'?edition='+e);
  }

  const handleWordClick=useCallback((article:ArticleView,word:string,sentence:string,triggerEl:HTMLButtonElement)=>{
    setSelectedWord({article,word,sentence,triggerEl});
  },[]);

  const closeWordPopover=useCallback(()=>{setSelectedWord(null);},[]);

  return <main className={'newspaper '+issue.edition} style={{'--paper':conf.paper,'--accent':conf.accent} as React.CSSProperties}>
    <div className="utility">
      <Link href="/" className="brand-home" aria-label="Daily Digest by DayDay 首頁"><BrandLogo/></Link>
      <nav aria-label="讀者導覽">
        <Link href="/issues">出刊日曆</Link>
        <Link href="/account">{scope.startsWith('account:')?'我的帳號':'閱讀紀錄'}</Link>
        <Link href="/about">關於</Link>
      </nav>
    </div>

    <header className="masthead">
      <div className="masthead-top">
        <span>THE WORLD, A LITTLE EVERY DAY.</span>
        <span>{issue.isDemo?'SAMPLE ISSUE':issue.reviewCopy?'PREVIEW EDITION':`每日出刊 · ${formatPublishTimeZh()}`}</span>
      </div>
      <h1>{issue.edition==='senior'?'DAILY DIGEST':<span className="masthead-wordmark">DAILY DIGEST</span>}</h1>
      <div className="dateline">
        <span>{issue.issueDate} · TAIPEI</span>
        <span>{issue.isDemo?'虛構樣刊':issue.reviewCopy?'尚未正式發布':`下期 ${nextDate} ${formatPublishTimeZh()}`}</span>
        <span>EDITION / {conf.name.toUpperCase()}</span>
      </div>
    </header>

    {(issue.isDemo||issue.reviewCopy)&&<div className="notice">
      <b>{issue.isDemo?'虛構樣刊':'試閱刊'}</b>
      <span>{issue.isDemo?'故事為虛構內容。':'本期尚未正式發布。'}</span>
    </div>}

    <div className="reading-bar" role="region" aria-label="閱讀控制列">
      <div className="edition-picker" role="group" aria-label="選擇英文程度">
        {editionKeys.map(e=><button key={e} type="button" aria-pressed={issue.edition===e} onClick={()=>changeEdition(e)}>
          <span>{editions[e].label}</span>
          <small>{e===issue.edition?issue.targetCefr:editions[e].cefr}</small>
        </button>)}
      </div>
      <div className="reading-bar-right">
        <div className="reading-progress-chip" aria-label={`已讀 ${read.length} / ${count} 篇`}>
          <BookOpen size={14} aria-hidden="true"/>
          <span>{read.length}/{count}</span>
          <progress max={count} value={read.length} aria-label="已讀篇數"/>
          {read.length>0&&<button type="button" className="reset-chip-btn" aria-label="重置本期已讀紀錄" onClick={reset}><RotateCcw size={12} aria-hidden="true"/></button>}
        </div>
        <PdfDownloads date={issue.issueDate} edition={issue.edition} preview={!isPublished} compact/>
      </div>
    </div>

    <ReadingStatus
      state={learning}
      today={today}
      complete={read.length===count}
      completionAt={completionAt}
      currentIssue={issue.issueDate===today}
      count={count}
      remaining={count-read.length}
      continueHref={continueHref}
      nextDate={isPublished?nextDate:undefined}
    />

    {read.length===count&&isPublished&&<CompletionShare date={issue.issueDate} edition={issue.edition} count={count} streak={Math.max(1,currentStreak)}/>}

    {storyId&&<div className="story-detail-nav">
      <Link className="back" href={'/issues/'+issue.issueDate+'?edition='+issue.edition}>← 返回本期{cn}則</Link>
      <span className="tap-lookup-tip">點擊英文單字可即時查詞</span>
    </div>}

    {!storyId&&<p className="tap-lookup-tip">小提示：點擊文章裡任何英文單字即可即時查詞、聽發音並加入生詞本。</p>}

    <section className={storyId?'story-detail':'article-grid'}>
      {issue.articles.filter(a=>!storyId||a.storyId===storyId).map((a,index)=><article className="article" id={'story-'+a.storyId} key={a.storyId}>
        <ArticleSpeech article={a} speech={speech}/>
        <ArticleContent
          article={a}
          issueDate={isPublished?issue.issueDate:undefined}
          imagePriority={index===0}
          activeSentenceIndex={speech.activeSentence?.storyId===a.storyId?speech.activeSentence.index:null}
          selectedWord={selectedWord?.article.storyId===a.storyId?selectedWord.word:null}
          onWordClick={(word,sentence,triggerEl)=>handleWordClick(a,word,sentence,triggerEl)}
        />
        <VocabularySave article={a} cards={learning.cards} onSave={progress.saveWord}/>
        {isPublished&&<LevelCompare key={issue.issueDate+':'+issue.edition+':'+a.storyId} date={issue.issueDate} currentEdition={issue.edition} storyId={a.storyId} onSwitchEdition={changeEdition}/>}
        {isPublished&&<ArticleTranslation key={issue.issueDate+':'+issue.revision+':'+issue.edition+':'+a.storyId} date={issue.issueDate} edition={issue.edition} storyId={a.storyId}/>}
        {quizzes[a.storyId]&&<ReadingQuiz quiz={quizzes[a.storyId]} scope={scope} profile={profile} date={issue.issueDate} storyId={a.storyId} edition={issue.edition}/>}
        {isPublished&&<ArticleShare key={issue.edition+':'+a.storyId} article={a} date={issue.issueDate} edition={issue.edition}/>}
        <div className="article-actions">
          {!storyId?<Link href={'/issues/'+issue.issueDate+'/stories/'+a.storyId+'?edition='+issue.edition}>專注閱讀 <ArrowUpRight size={14} aria-hidden="true"/></Link>:<span/>}
          <button type="button" aria-pressed={read.includes(a.storyId)} onClick={()=>toggle(a.storyId)}>
            {read.includes(a.storyId)?<><Check size={15} aria-hidden="true"/> 已讀完</>:'讀完了 ○'}
          </button>
        </div>
      </article>)}
    </section>

    <div className="end-note">
      <span>✦</span>
      <h2>{read.length===count?'本期的'+cn+'則，讀完了！':'A little reading. A wider world.'}</h2>
      <p>{read.length===count?`辛苦了！下一期 ${nextDate} ${formatPublishTimeZh()} 見，也可以先複習生詞。`:'每天四篇世界新聞，用適合你的英文認識世界。'}</p>
    </div>

    <VocabularyNotebook key={scope+':'+profile} state={learning} today={today} onBegin={progress.beginReview} onAnswer={progress.answerReview} onRemove={progress.removeWord}/>
    <WeeklyReading state={learning} today={today} issueDate={issue.issueDate} edition={issue.edition}>
      <WeeklyQuizScore scope={scope} profile={profile} today={today}/>
    </WeeklyReading>

    <AccountSync scope={scope} view={isPublished?{issueDate:issue.issueDate,edition:issue.edition,storyId:storyId??null}:undefined}/>

    <SiteFooter>
      {canPersist?(scope.startsWith('account:')?'閱讀紀錄在此裝置暫存，連線後同步到帳號':'閱讀紀錄儲存在此瀏覽器，無須登入即可使用'):'瀏覽器未允許儲存，重整後可能清除閱讀紀錄'}
    </SiteFooter>

    <WordLookupPopover
      target={selectedWord}
      date={issue.issueDate}
      edition={issue.edition}
      liveLookup={isPublished}
      preloadedGlossary={preloadedGlossary}
      cards={learning.cards}
      onSaveCustomWord={progress.saveCustomWord}
      onClose={closeWordPopover}
    />
  </main>;
}
