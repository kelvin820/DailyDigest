import {hash} from '../pipeline/state.mjs';
import {quizSlot,quizErrors,type Question} from '../learning/quiz';
import {validQuiz,sourceHash} from '../learning/quiz-server';
import {jobKey,saveJob,releaseKey} from './web-jobs';
import type {DocumentStore} from './web-store';
import type {WebJob,WebRelease} from './web-types';
import type {Edition} from '../../config/editions';

export const learningFingerprint=(job:Pick<WebJob,'learningVersion'|'quizzes'>)=>job.learningVersion?hash({version:job.learningVersion,quizzes:job.quizzes??{}}):undefined;
export function quizzesReady(job:WebJob){
  if(!job.learningVersion)return true;
  return job.editions.length===3&&job.editions.every(e=>e.articles.length===4&&e.articles.every(a=>validQuiz(job.quizzes?.[quizSlot(e.edition,a.storyId)],a)));
}
export async function lockLearning(store:DocumentStore,id:string,expected?:string){
  const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
  if(!job.learningVersion)return job;
  if(job.status!=='needs_review'||job.activeStep||job.quizRequest)throw Error('JOB_CONFLICT');
  if(expected!==learningFingerprint(job)||!quizzesReady(job))throw Error('QUIZ_REVIEW_CHANGED');
  if(!job.quizLockedAt){job.quizLockedAt=new Date().toISOString();await saveJob(store,job);}return job;
}
export async function editableQuiz(store:DocumentStore,id:string,expected:string,edition:Edition,storyId:string){
  const job=await store.get<WebJob>(jobKey(id));if(!job)throw Error('NOT_FOUND');
  if(job.status!=='needs_review'||job.activeStep||job.lease&&job.lease.expiresAt>Date.now())throw Error('JOB_CONFLICT');
  if(!job.learningVersion||learningFingerprint(job)!==expected)throw Error('QUIZ_REVIEW_CHANGED');
  const release=await store.get<WebRelease>(releaseKey(job.issueDate));if(release?.jobId===id)throw Error('PUBLISHED_QUIZ_IMMUTABLE');
  if(job.quizLockedAt)throw Error('PUBLICATION_IN_PROGRESS');
  const article=job.editions.find(e=>e.edition===edition)?.articles.find(a=>a.storyId===storyId),quiz=job.quizzes?.[quizSlot(edition,storyId)];
  if(!article||!quiz||quiz.sourceHash!==sourceHash(article))throw Error('QUIZ_SOURCE_CHANGED');
  return {job,article,quiz};
}
export async function editQuiz(store:DocumentStore,id:string,input:{expected:string;edition:Edition;storyId:string;index?:number;question?:Question;approve?:boolean;regenerateId?:string}){
  const {job,article,quiz}=await editableQuiz(store,id,input.expected,input.edition,input.storyId);
  if(input.approve){
    const errors=quizErrors(quiz.questions,article);if(errors.length)throw Error('QUIZ_EVIDENCE_INVALID');
    quiz.review={status:'pass',by:'editor',issues:[],at:new Date().toISOString()};
  }else if(input.regenerateId){
    job.quizRequest={id:input.regenerateId,edition:input.edition,storyId:input.storyId,index:input.index!,startAttempt:job.version+1};
    job.status='pending';job.error=null;job.execution='workflow';
  }else{
    if(input.index===undefined||!input.question||input.question.kind!==quiz.questions[input.index]?.kind)throw Error('QUIZ_QUESTION_INVALID');
    quiz.questions[input.index]=input.question;quiz.review={status:'needs_review',by:'editor',issues:quizErrors(quiz.questions,article)};
  }
  job.events.push({at:new Date().toISOString(),message:input.approve?'已人工核對三題測驗 · '+input.edition:input.regenerateId?'已排程單題重生，保留正文、配圖與 PDF':'已保存單題修訂，請核對三題再通過'});
  await saveJob(store,job);return job;
}
