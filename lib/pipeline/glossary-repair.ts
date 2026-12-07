import {z} from 'zod';
import {vocabularySchema} from '../schemas/edition';
import {containsTerm} from '../content/core.mjs';
import {learningTermKey} from '../content/vocabulary.mjs';
import {questionSchema,type Question} from '../learning/quiz';

export function glossaryRepairSchema(body:string,previous:string[],quiz?:Question[]){
 const term=vocabularySchema.shape.term.refine(value=>containsTerm(body,value)&&!previous.some(old=>learningTermKey(old)===learningTermKey(value)), 'Use an exact word or phrase present in the body, without repeating an earlier edition.');
 const base=z.object({vocabulary:z.array(vocabularySchema.extend({term})).length(2).refine(values=>new Set(values.map(v=>learningTermKey(v.term))).size===2)}).strict();
 if(!quiz)return base;
 return base.extend({vocabularyQuestion:questionSchema.extend({kind:z.literal('vocabulary'),term:z.string().min(1)})}).superRefine((value,c)=>{
  const q=value.vocabularyQuestion,normal=(s:string)=>s.normalize('NFKC').replace(/\s+/g,' ').trim();
  if(!value.vocabulary.some(v=>normal(v.term).toLowerCase()===normal(q.term).toLowerCase())||!containsTerm(q.evidenceQuote,q.term)||!normal(body).includes(normal(q.evidenceQuote))||quiz.some(old=>old.kind==='fact'&&old.question.toLowerCase()===q.question.toLowerCase()))c.addIssue({code:'custom',message:'The replacement vocabulary question must use a final glossary term in an exact body quote and differ from both retained fact questions.'});
 });
}
