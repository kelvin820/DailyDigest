'use client';
import {useEffect,useState,useSyncExternalStore} from 'react';
import type {EditionView} from '../lib/schemas/edition';
import type {PublicQuiz} from '../lib/learning/quiz';
import {answerQuestion,parseResult,quizResultKey,quizResultPrefix,quizWeek} from '../lib/learning/quiz-results';
import {readSetting,writeSetting,subscribe,listSettings} from '../lib/reader/storage';
import type {Edition} from '../config/editions';

export function useReadingQuizzes(issue:EditionView){
  const key=issue.issueDate+':'+issue.edition+':'+issue.revision;
  const [loaded,setLoaded]=useState<{key:string;quizzes:Record<string,PublicQuiz>}>({key:'',quizzes:{}});
  useEffect(()=>{
    const controller=new AbortController();
    fetch(`/api/issues/${issue.issueDate}/quizzes?edition=${issue.edition}&revision=${issue.revision}`,{signal:controller.signal})
      .then(async r=>{if(!r.ok)throw Error('QUIZ_UNAVAILABLE');return r.json();}).then(d=>setLoaded({key,quizzes:d.quizzes??{}})).catch(()=>{if(!controller.signal.aborted)setLoaded({key,quizzes:{}});});
    return ()=>controller.abort();
  },[key,issue.issueDate,issue.edition,issue.revision]);
  return loaded.key===key?loaded.quizzes:{};
}
export function ReadingQuiz({quiz,scope,profile,date,storyId,edition}:{quiz:PublicQuiz;scope:string;profile:string;date:string;storyId:string;edition:Edition}){
  const key=quizResultKey(scope,profile,date,storyId,edition);
  const raw=useSyncExternalStore(subscribe,()=>readSetting(key),()=>null),saved=parseResult(raw,quiz.quizHash);
  function answer(index:number,choice:number){const current=parseResult(readSetting(key),quiz.quizHash);writeSetting(key,JSON.stringify(answerQuestion(current,quiz,{issueDate:date,storyId,level:edition,index,choice})));}
  return <details className="reading-quiz"><summary>測驗一下 · 3 題</summary><p className="learning-note">依這篇文章作答，每題選一次；作答後會顯示解釋。</p>
    {quiz.questions.map((q,index)=>{const chosen=saved?.answers[index]??null,answered=chosen!==null,correct=chosen===q.answer;
      return <fieldset key={index} className="quiz-question"><legend lang="en">{index+1}. {q.question}</legend><div className="quiz-options">{q.options.map((option,i)=><button type="button" key={i} lang="en" disabled={answered} aria-pressed={chosen===i} onClick={()=>answer(index,i)}><span>{String.fromCharCode(65+i)}.</span> {option}</button>)}</div>
        {answered&&<div className={correct?'quiz-feedback quiz-correct':'quiz-feedback quiz-incorrect'} role="status"><strong>{correct?'答對了 ✓':'正確答案：'+String.fromCharCode(65+q.answer)}</strong><p lang="en">{q.explanation}</p><details><summary>回看原文依據</summary><blockquote lang="en">{q.evidenceQuote}</blockquote></details></div>}
      </fieldset>;
    })}
    {saved?.completedAt&&<p className="quiz-total" role="status">本篇測驗 {saved.score}／3 · {scope.startsWith('account:')?'已保存，連線後同步':'已保存本機成績'}</p>}
  </details>;
}
export function WeeklyQuizScore({scope,profile,today}:{scope:string;profile:string;today:string}){
  const prefix=quizResultPrefix(scope,profile),raw=useSyncExternalStore(subscribe,()=>JSON.stringify(listSettings(prefix)),()=>'[]');
  if(!today)return null;
  const records=(JSON.parse(raw) as [string,string|null][]).flatMap(([,value])=>{const r=parseResult(value);return r?[r]:[];}),summary=quizWeek(records,today);
  return summary.count?<p className="weekly-quiz-score">本週測驗平均 {summary.average.toFixed(1)}／3 · 已完成 {summary.count} 份測驗</p>:null;
}
