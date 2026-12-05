'use client';
import {useId,useRef,useState} from 'react';
import {editorialFetch} from './EditorGate';
import type {LearningQuiz,Question} from '../lib/learning/quiz';
import type {ArticleView} from '../lib/schemas/edition';
import type {Edition} from '../config/editions';

function QuestionEditor({question,index,article,disabled,onSave,onRegenerate}:{question:Question;index:number;article:ArticleView;disabled:boolean;onSave:(question:Question)=>void;onRegenerate:()=>void}){
 const id=useId(),[draft,setDraft]=useState<Question>(question);
 return <details className="quiz-question-editor"><summary>第 {index+1} 題 · {question.kind==='vocabulary'?'單字語境':'文章理解'}</summary><fieldset disabled={disabled}>
  <label htmlFor={id+'question'}>題目<textarea id={id+'question'} lang="en" rows={2} maxLength={300} value={draft.question} onChange={e=>setDraft({...draft,question:e.target.value})}/></label>
  {draft.options.map((o,i)=><label key={i} htmlFor={id+'option'+i}>{String.fromCharCode(65+i)} 選項<input id={id+'option'+i} lang="en" maxLength={180} value={o} onChange={e=>setDraft({...draft,options:draft.options.map((v,n)=>n===i?e.target.value:v)})}/></label>)}
  <label htmlFor={id+'answer'}>正確答案<select id={id+'answer'} value={draft.answer} onChange={e=>setDraft({...draft,answer:Number(e.target.value)})}>{[0,1,2,3].map(i=><option key={i} value={i}>{String.fromCharCode(65+i)}</option>)}</select></label>
  {question.kind==='vocabulary'&&<label htmlFor={id+'term'}>考查生詞<select id={id+'term'} value={draft.term??''} onChange={e=>setDraft({...draft,term:e.target.value})}><option value="">請選擇本篇生詞</option>{article.vocabulary.map(v=><option key={v.term} value={v.term}>{v.term}</option>)}</select></label>}
  <label htmlFor={id+'explanation'}>答案解釋<textarea id={id+'explanation'} lang="en" rows={2} maxLength={500} value={draft.explanation} onChange={e=>setDraft({...draft,explanation:e.target.value})}/></label>
  <label htmlFor={id+'quote'}>原文依據（複製正文原句）<textarea id={id+'quote'} lang="en" rows={3} maxLength={1000} value={draft.evidenceQuote} onChange={e=>setDraft({...draft,evidenceQuote:e.target.value})}/></label>
  <button type="button" onClick={()=>onSave(draft)}>保存第 {index+1} 題</button><button type="button" onClick={onRegenerate}>只重生第 {index+1} 題</button>
 </fieldset></details>;
}
export function QuizEditor({id,article,edition,quiz,fingerprint,disabled,retryAllowed,onChanged}:{id:string;article:ArticleView;edition:Edition;quiz?:LearningQuiz;fingerprint?:string;disabled:boolean;retryAllowed?:boolean;onChanged:()=>void}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),requestId=useRef<string|null>(null);
 async function send(action:'save'|'approve'|'regenerate'|'retry',index?:number,question?:Question){
  if(!fingerprint)return;setBusy(true);setMessage('正在儲存…');
  try{
   if(action==='regenerate')requestId.current??=crypto.randomUUID();
   const result=await editorialFetch(`/api/editorial/jobs/${id}/quizzes`,{method:'POST',body:JSON.stringify(action==='retry'?{action}:{action,edition,storyId:article.storyId,expected:fingerprint,...(index!==undefined?{index}:{}),...(question?{question}:{}),...(action==='regenerate'?{requestId:requestId.current}:{})})});
   requestId.current=null;setMessage(result.alreadyCompleted?'這次單題工作已完成，已讀取既有結果。':result.accepted?'已交給背景工作，只處理這一題。':action==='approve'?'三題已核對通過。':'已保存，請核對三題並通過。');
  }catch(error){setMessage((error as Error).message);}finally{setBusy(false);onChanged();}
 }
 return <section className="quiz-editor"><h3>理解測驗 · 3 題</h3>{quiz?<><p>{quiz.review.status==='pass'?'已通過 · '+(quiz.review.by==='editor'?'人工核對':'模型複核'):'待處理 · 請核對答案、原文依據與生詞語境'}</p>{quiz.review.issues.length>0&&<ul className="quality-reminder">{quiz.review.issues.map((text,i)=><li key={i}>{text}</li>)}</ul>}
   <ol className="quiz-review-preview">{quiz.questions.map((q,i)=><li key={i}><strong lang="en">{q.question}</strong><ol type="A" lang="en">{q.options.map((o,n)=><li key={n}>{o}{n===q.answer?' ✓':''}</li>)}</ol><p lang="en">{q.explanation}</p><blockquote lang="en">{q.evidenceQuote}</blockquote></li>)}</ol>
   {quiz.questions.map((q,index)=><QuestionEditor key={JSON.stringify(q)} question={q} index={index} article={article} disabled={disabled||busy} onSave={question=>void send('save',index,question)} onRegenerate={()=>void send('regenerate',index)}/>)}
   <button type="button" disabled={disabled||busy} onClick={()=>void send('approve')}>已核對這篇三題，通過測驗審核</button>
  </>:<p>尚未生成本篇測驗。</p>}{retryAllowed&&<button type="button" disabled={busy} onClick={()=>void send('retry')}>保留全文與 PDF，重試單題</button>}
  <p className="review-help">修題與單題重生保留正文、配圖和 PDF。單題重生會計入模型用量；完成後需再人工核對。</p>{message&&<p role="status">{message}</p>}
 </section>;
}
