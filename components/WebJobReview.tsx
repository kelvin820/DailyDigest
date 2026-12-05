'use client';
import {useEffect,useState,useRef} from 'react';
import Link from 'next/link';
import {editionKeys,editions,type Edition} from '../config/editions';
import type {WebJobReview as WebJob} from '../lib/editorial/web-types';
import type {SourceChoice} from '../lib/editorial/library';
import {ArticleContent} from './Article';
import {editorialFetch} from './EditorGate';
import {modelStepTimings} from '../lib/editorial/web-timing';
import {jobStatus} from './EditorialDesk';
import {StoryRegeneration} from './StoryRegeneration';
import {ReadingQuality} from './ReadingQuality';
import {QuizEditor} from './QuizEditor';
import {quizSlot} from '../lib/learning/quiz';

function publicationMessage(error?:string|null){
 const text=error||'';
 if(text.includes('PDF_TOO_LARGE')){const bytes=text.match(/"bytes":(\d+)/)?.[1],limit=text.match(/"limitBytes":(\d+)/)?.[1];return '正式 PDF 超過檔案大小上限'+(bytes&&limit?'（'+(Number(bytes)/1e6).toFixed(2)+' MB，上限 '+(Number(limit)/1e6).toFixed(0)+' MB）':'')+'。';}
 if(text.includes('PDF_OVERFLOW'))return '正式 PDF 的文章或單字超出版面。';
 if(text.includes('PDF_MISSING_IMAGE'))return '正式 PDF 有圖片無法載入。';
 if(text.includes('PDF_STORAGE')||text.includes('PDF_CHECKS_FAILED'))return 'PDF 儲存或檔案核對尚未通過。';
 if(text.includes('PDF_LAYOUT')||text.includes('PDF_PAGE_COUNT'))return '正式 PDF 的排版或頁數檢查尚未通過。';
 return '發布步驟尚未完成，詳細原因已記錄。';
}

export function WebJobReview({id,choices}:{id:string;choices:SourceChoice[]}){
 const [publication,setPublication]=useState<{status:string;pdfs:number;error?:string|null;approvedAt?:string;failures?:{at:string;detail:string}[]}|null>(null);
 const lastFingerprint=useRef('');
 const [quizFingerprint,setQuizFingerprint]=useState<string|undefined>();
 const [recoveryVersion,setRecoveryVersion]=useState(0);
 const [job,setJob]=useState<WebJob|null>(null),[error,setError]=useState(''),[running,setRunning]=useState(false),[edition,setEdition]=useState<Edition>('elementary'),[fingerprint,setFingerprint]=useState(''),[canPublish,setCanPublish]=useState(false),[reviewed,setReviewed]=useState(false),[published,setPublished]=useState(false),[publishing,setPublishing]=useState(false);
 useEffect(()=>{
  let active=true,timer:ReturnType<typeof setTimeout>;
  async function refresh(advance=false){
   try{
    const data=await editorialFetch('/api/editorial/jobs/'+id,advance?{method:'POST',headers:{'X-DayDay-Advance':'confirmed'}}:{});if(!active)return;
    const reviewKey=data.fingerprint+':'+(data.learningFingerprint??'');if(lastFingerprint.current&&lastFingerprint.current!==reviewKey)setReviewed(false);lastFingerprint.current=reviewKey;setQuizFingerprint(data.learningFingerprint);if(data.publication?.approvedAt)setReviewed(true);setJob(data.job);setFingerprint(data.fingerprint);setCanPublish(data.canPublish);setPublished(!!data.published);setPublication(data.publication);if(data.published||data.publication?.status==='failed')setPublishing(false);
    if(['pending','running'].includes(data.job.status)||data.publication?.status==='preparing')timer=setTimeout(()=>refresh(running&&data.job.execution!=='workflow'),4000);
   }catch(e){if(active){setError((e as Error).message);setRunning(false);}}
  }
  refresh();return()=>{active=false;clearTimeout(timer);};
 },[id,running,recoveryVersion]);
 const issue=job?.editions.find(i=>i.edition===edition);
 async function retryPdfs(){setError('');try{const data=await editorialFetch('/api/editorial/jobs/'+id,{method:'PATCH'});setJob(data.job);setRunning(true);setRecoveryVersion(v=>v+1);}catch(e){setError((e as Error).message);}}
 async function publish(){setPublishing(true);setError('');try{const result=await editorialFetch('/api/editorial/jobs/'+id+'/publish',{method:'POST',body:JSON.stringify({fingerprint,reviewed,...(quizFingerprint?{learningFingerprint:quizFingerprint}:{})})});if(result.released)setPublished(true);else{setPublication({status:'preparing',pdfs:publication?.pdfs??0});setRecoveryVersion(v=>v+1);}}catch(e){setError((e as Error).message);}finally{setPublishing(false);}}
 if(!job)return <p role={error?'alert':'status'}>{error||'正在讀取生成工作…'}</p>;
 return <><header><p className="eyebrow">DAYDAY EDITORIAL</p><h1>{job.issueDate} · {published?'已發布':publication?.status==='preparing'?'已核准 · 發布中':publication?.status==='failed'?'發布需處理':Object.values(job.imageErrors??{}).includes('IMAGE_BUDGET_EXCEEDED')?'配圖待處理':jobStatus(job.status)}</h1><p>已記錄 {job.usage.calls} 次模型回應 · {(job.usage.inputTokens+job.usage.outputTokens).toLocaleString()} tokens · {job.pdfs.length} / 6 份 PDF</p><p className="review-help">金額依供應商實際計費；未設定費率時只顯示呼叫與 token 用量。</p></header>{error&&<p role="alert">{error}</p>}{['pending','running'].includes(job.status)&&<section className="editor-progress"><p role="status">{job.quizRequest?'背景工作只重生指定的一題，正文、配圖與 PDF 都保留。':job.execution==='workflow'?'瀏覽只讀取進度；背景工作獨立執行。':running?'你已選擇繼續生成，完成結果會儲存。':'目前只瀏覽已儲存內容，不會寫稿、生圖或重新製作 PDF。'}</p>{job.execution!=='workflow'&&<button onClick={()=>{setError('');setRunning(!running);}}>{running?'完成這批後暫停':'繼續生成'}</button>}</section>}{job.status==='needs_attention'&&<aside className="source-audit"><h2>需要處理</h2><p>{job.error==='USAGE_RECONCILIATION_REQUIRED'?'上次請求的結果或用量尚未確認，系統已停止，避免重複呼叫。請保留此工作紀錄，核對後再處理。':job.error==='BUDGET_EXCEEDED'?'今天的生成額度已用盡，已完成的結果仍保存在資料庫。':'生成未全部完成，已保存成功步驟與錯誤紀錄。'}</p><code>{job.error}</code><p>你仍可查看下方已儲存的紀錄。</p>{!job.editions.length&&!job.activeStep&&(job.error==='GENERATION_FAILED'||job.error?.startsWith('NEEDS_REVIEW:'))&&<><button onClick={retryPdfs}>依檢查結果繼續生成</button><p>保留先前成功回應；新的模型步驟會計入生成額度。</p></>}{!job.quizRequest&&job.editions.length===3&&!job.activeStep&&!Object.values(job.imageStates??{}).some(s=>s!=='done')&&<button onClick={retryPdfs}>只重試 PDF，保留已生成稿件</button>}</aside>}<details open={!issue} className="review-records"><summary>生成進度與 log</summary><p>已完成步驟：{modelStepTimings(job.events).map(g=>g.label+' '+g.count+' 次／'+Math.round(g.ms/1000)+' 秒').join(' · ')}。紀錄時間包含模型請求與存檔。</p><ol>{job.events.map((e,i)=><li key={i}><time>{new Date(e.at).toLocaleTimeString('zh-TW',{timeZone:'Asia/Taipei'})}</time> · {e.message}</li>)}</ol>{publication?.failures?.length? <><h3>正式發布紀錄</h3><ol>{publication.failures.map((f,i)=><li key={i}><time>{new Date(f.at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'})}</time> · {f.detail}</li>)}</ol></>:null}<p>工作編號：{job.id}</p></details>{issue&&<><section className="reading-tools"><div className="edition-picker">{editionKeys.map(e=><button key={e} aria-pressed={edition===e} onClick={()=>setEdition(e)}>{editions[e].label}<small>{editions[e].cefr}</small></button>)}</div><div className="downloads">{job.pdfs.filter(p=>p.edition===edition).map(p=><a key={p.mode} href={'/api/editorial/files?id='+id+'&edition='+edition+'&mode='+p.mode}>{p.mode==='color'?'彩色':'省墨'} PDF · {p.pages} 頁</a>)}</div></section><section className={'newspaper review-paper '+edition} style={{'--paper':editions[edition].paper,'--accent':editions[edition].accent} as React.CSSProperties}><div className="article-grid">{issue.articles.map(a=>{const review=job.reviews.find(r=>r.edition===edition&&r.storyId===a.storyId);return <article key={a.storyId} className="article"><ArticleContent article={a}/><ReadingQuality article={a} issue={issue}/>{job.learningVersion&&<QuizEditor id={id} article={a} edition={edition} quiz={job.quizzes?.[quizSlot(edition,a.storyId)]} fingerprint={quizFingerprint} disabled={published||job.status!=='needs_review'||!!job.quizLockedAt} retryAllowed={!!job.quizRequest&&job.status==='needs_attention'&&!job.activeStep&&['MODEL_SCHEMA_INVALID','QUIZ_QUESTION_INVALID','QUIZ_START_FAILED'].includes(job.error??'')} onChanged={()=>setRecoveryVersion(v=>v+1)}/>}<section className="editorial-assessment"><h3>模型複核</h3>{review?<><p>事實：{review.factual_status} · 程度：{review.level_fit} · 適齡：{review.suitability}</p>{review.issues.map((r,i)=><p key={i}>{r.severity} · {r.reason} · {r.suggested_action}</p>)}</>:<p>尚未完成複核</p>}</section>{job.status==='needs_review'&&<StoryRegeneration initialScope="current" key={edition+fingerprint+a.storyId} base={{kind:'benchmark',id,fingerprint,round:1}} storyId={a.storyId} category={a.category} edition={edition} choices={choices} usedStoryIds={issue.articles.map(a=>a.storyId)}/>}</article>;})}</div></section></>}<section className="review-summary"><h2>審核與放行</h2>{!published&&publication?.status==='preparing'&&<p role="status">已收到核准，正在背景準備正式 PDF：{publication.pdfs} / 6。你可以離開此頁，完成後會自動發布。</p>}{!published&&publication?.status==='failed'&&<p role="alert">正式發布尚未成功：{publicationMessage(publication.error)}稿件與插畫已保留；再次核准會沿用已完成的正式 PDF。</p>}{!published&&Object.values(job.imageErrors??{}).includes('IMAGE_BUDGET_EXCEEDED')&&<p role="alert">配圖額度不足，仍缺 {Object.values(job.imageStates??{}).filter(s=>s!=='done').length} 張圖片。這是配圖尚未完成，不能用「重試 PDF」放行。</p>}{published?<p>已儲存發布紀錄，<Link href={'/issues/'+job.issueDate}>閱讀這一期 →</Link></p>:<><p>請檢查三版正文、來源、單字與六份 PDF。核准後由背景工作準備正式 PDF，完成後更新首頁與已出刊日曆。瀏覽審核不會重新生成 PDF。</p>{!canPublish&&<p role="status">{job.pdfs.length<6?'PDF 尚未完成，完成後即可放行；稿件已儲存。':'模型複核或稿件檢查仍有未通過項目，請先修訂需要處理的文章。'}</p>}<label className="editor-confirm"><input type="checkbox" disabled={!canPublish||publication?.status==='preparing'} checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>{job.learningVersion?'我已檢查這個版本的三版內容、測驗與 PDF':'我已檢查這個版本的三版內容與 PDF'}</label><button className="review-publish" disabled={!canPublish||!reviewed||publishing||publication?.status==='preparing'} onClick={publish}>{publishing?'正在發布…':'審核通過並發布'}</button></>}</section></>;
}
