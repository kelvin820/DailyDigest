import {z} from 'zod';
import type {PublicQuiz} from './quiz';
import type {Edition} from '../../config/editions';
import {localDay,weekStart,shiftDay} from '../reader/learning';
export const resultSchema=z.object({version:z.literal(1),issueDate:z.iso.date(),storyId:z.string(),level:z.enum(['elementary','junior','senior']),quizHash:z.string().regex(/^[a-f0-9]{64}$/),
  answers:z.array(z.number().int().min(0).max(3).nullable()).length(3),score:z.number().int().min(0).max(3),total:z.literal(3),completedAt:z.iso.datetime().optional()}).strict();
export type QuizResult=z.infer<typeof resultSchema>;
export const quizResultPrefix=(scope:string,profile:string)=>`dd:quiz:v1:${scope}:${profile}:`;
export const quizResultKey=(scope:string,profile:string,date:string,storyId:string,level:Edition)=>quizResultPrefix(scope,profile)+date+':'+storyId+':'+level;
export function parseResult(raw:string|null,quizHash?:string){try{const p=resultSchema.safeParse(raw?JSON.parse(raw):null);return p.success&&(!quizHash||p.data.quizHash===quizHash)?p.data:null;}catch{return null;}}
export function answerQuestion(previous:QuizResult|null,quiz:PublicQuiz,input:{issueDate:string;storyId:string;level:Edition;index:number;choice:number},now=new Date()):QuizResult{
  const result:QuizResult=previous?.quizHash===quiz.quizHash?structuredClone(previous):{version:1,issueDate:input.issueDate,storyId:input.storyId,level:input.level,quizHash:quiz.quizHash,answers:[null,null,null],score:0,total:3};
  if(!Number.isInteger(input.index)||input.index<0||input.index>2||!Number.isInteger(input.choice)||input.choice<0||input.choice>3||result.answers[input.index]!==null)return result;
  result.answers[input.index]=input.choice;
  result.score=result.answers.reduce<number>((total,a,i)=>total+(a!==null&&a===quiz.questions[i].answer?1:0),0);
  if(result.answers.every(a=>a!==null))result.completedAt??=now.toISOString();return result;
}
export function quizWeek(results:QuizResult[],today:string){const start=weekStart(today),end=shiftDay(start,7),completed=results.filter(r=>{const day=r.completedAt?localDay(new Date(r.completedAt)):'';return day>=start&&day<end&&day<=today;});return {count:completed.length,average:completed.length?completed.reduce((s,r)=>s+r.score,0)/completed.length:0};}
