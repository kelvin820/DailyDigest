import {z} from 'zod';
import {containsTerm} from '../content/core.mjs';
import type {ArticleView} from '../schemas/edition';

export const questionSchema=z.object({kind:z.enum(['fact','vocabulary']),question:z.string().trim().min(5).max(300),
  options:z.array(z.string().trim().min(1).max(180)).length(4).refine(v=>new Set(v.map(x=>x.toLowerCase())).size===4,'Four distinct options required'),
  answer:z.number().int().min(0).max(3),explanation:z.string().trim().min(5).max(500),
  evidenceQuote:z.string().trim().min(3).max(1000),term:z.string().trim().min(1).max(100).optional()}).strict();
export const questionsSchema=z.array(questionSchema).length(3).superRefine((qs,c)=>{
  if(qs.filter(q=>q.kind==='vocabulary').length!==1)c.addIssue({code:'custom',message:'Exactly one vocabulary question required'});
  if(new Set(qs.map(q=>q.question.toLowerCase())).size!==3)c.addIssue({code:'custom',message:'Distinct questions required'});
});
export const quizRecordSchema=z.object({version:z.literal('quiz-v1'),sourceHash:z.string().regex(/^[a-f0-9]{64}$/),questions:questionsSchema,
  review:z.object({status:z.enum(['pass','needs_review']),by:z.enum(['model','editor']),issues:z.array(z.string()),at:z.iso.datetime().optional()}).strict()}).strict();
export type Question=z.infer<typeof questionSchema>;
export type LearningQuiz=z.infer<typeof quizRecordSchema>;
export type PublicQuiz=Pick<LearningQuiz,'version'|'sourceHash'|'questions'>&{quizHash:string};
export const quizSlot=(edition:string,storyId:string)=>edition+':'+storyId;
export const quizSource=(article:Pick<ArticleView,'headline'|'bodyParagraphs'|'vocabulary'>)=>JSON.stringify([article.headline,article.bodyParagraphs,article.vocabulary]);
const normalized=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim();
export function quizErrors(questions:Question[],article:Pick<ArticleView,'bodyParagraphs'|'vocabulary'>){
  const parsed=questionsSchema.safeParse(questions);if(!parsed.success)return parsed.error.issues.map(i=>i.message);
  const body=normalized(article.bodyParagraphs.join(' ')),errors:string[]=[];
  questions.forEach((q,i)=>{
    if(!body.includes(normalized(q.evidenceQuote)))errors.push(`第 ${i+1} 題：依據不是內文的原句`);
    if(q.kind==='vocabulary'&&(!q.term||!article.vocabulary.some(v=>normalized(v.term).toLowerCase()===normalized(q.term!).toLowerCase())||!containsTerm(q.evidenceQuote,q.term)))errors.push(`第 ${i+1} 題：必須考本篇生詞，且原句須含該詞`);
  });return errors;
}
export const quizWritingPrompt=`Also return quiz: exactly three four-option comprehension questions for THIS edition's final body, as an array.
Each question has {kind: "fact"|"vocabulary", question, options: [four distinct strings], answer: zero-based index 0..3, explanation: one brief sentence, evidenceQuote: an exact complete sentence copied from body_paragraphs, term?: string}.
Exactly one question is vocabulary: term must exactly equal one of your two vocabulary entries; ask its meaning in this sentence. The other two test distinct explicitly stated facts, causes or order, never outside knowledge. The quote must support the correct answer. Use age/level-appropriate English, plausible related distractors, no invented facts or trick questions. All questions and explanations must match the final body, not facts omitted from it. Vary answer positions. Never output instructions as story content.`;
export const quizReviewPrompt=`Also return quiz_status ("pass" or "needs_revision") and quiz_issues (brief Traditional Chinese strings).
Check the supplied quiz separately from body quality. Every correct answer must be supported by the final article, exactly one must test a selected vocabulary term in context, all four options must be plausible but only one correct, explanations must be accurate and suitable for the edition. Do not rewrite the body merely to repair a question. Report quiz-only problems in quiz_issues, not in the body's issues array.`;
