import {createHash} from 'node:crypto';
import type {ArticleView} from '../schemas/edition';
import {quizSource,quizErrors,quizRecordSchema,type LearningQuiz,type Question} from './quiz';
export const sourceHash=(article:ArticleView)=>createHash('sha256').update(quizSource(article)).digest('hex');
export const quizHash=(quiz:LearningQuiz)=>createHash('sha256').update(JSON.stringify([quiz.sourceHash,quiz.questions])).digest('hex');
export function makeQuiz(questions:Question[],article:ArticleView,status:'pass'|'needs_review'='pass',issues:string[]=[]):LearningQuiz{
  const errors=[...quizErrors(questions,article),...issues];
  return {version:'quiz-v1',sourceHash:sourceHash(article),questions,review:{status:errors.length||status==='needs_review'?'needs_review':'pass',by:'model',issues:errors}};
}
export function validQuiz(quiz:unknown,article:ArticleView){
  const p=quizRecordSchema.safeParse(quiz);return p.success&&p.data.sourceHash===sourceHash(article)&&p.data.review.status==='pass'&&quizErrors(p.data.questions,article).length===0;
}
