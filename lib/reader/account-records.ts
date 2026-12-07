import {z} from 'zod';
import {emptyLearning,parseLearning,readSchema,cardSchema,sessionSchema,storyKey,type LearningState} from './learning';
import {resultSchema} from '../learning/quiz-results';
export type Records=Record<string,unknown>;
export const viewSchema=z.object({issueDate:z.iso.date(),edition:z.enum(['elementary','junior','senior']),storyId:z.string().min(1).max(200).nullable(),viewedAt:z.iso.datetime()}).strict();
export const viewId=(view:z.infer<typeof viewSchema>)=>JSON.stringify([view.issueDate,view.edition,view.storyId]);
export const operationSchema=z.object({key:z.string().min(1).max(2000),value:z.json(),changed_at:z.iso.datetime(),op_id:z.uuid()}).strict();
export type Operation=z.infer<typeof operationSchema>;
export function validRecord(key:string,value:unknown):boolean{
 const split=key.indexOf(':'),kind=split<0?key:key.slice(0,split),id=key.slice(split+1);
 if(!['read','day','completion','card','review','quiz','legacy','edition','view'].includes(kind))return false;
 if(value===null)return key==='edition'||id.length>0;
 if(kind==='edition')return key==='edition'&&['elementary','junior','senior'].includes(String(value));
 if(kind==='read'){const p=readSchema.safeParse(value);return p.success&&id===storyKey(p.data.issueDate,p.data.storyId);}
 if(kind==='card'){const p=cardSchema.safeParse(value);return p.success&&id===p.data.id;}
 if(kind==='view'){const p=viewSchema.safeParse(value);return p.success&&id===viewId(p.data);}
 if(kind==='day')return z.iso.date().safeParse(id).success&&value===true;
 if(kind==='completion')return /^\d{4}-\d{2}-\d{2}:/.test(id)&&z.iso.datetime().safeParse(value).success;
 if(kind==='review')return z.iso.date().safeParse(id).success&&sessionSchema.safeParse(value).success;
 if(kind==='quiz'){const p=resultSchema.safeParse(value);return p.success&&id===p.data.issueDate+':'+p.data.storyId+':'+p.data.level;}
 return /^\d{4}-\d{2}-\d{2}:(elementary|junior|senior):.+/.test(id)&&value==='read';
}
export function learningRecords(state:LearningState):Records{
 return Object.fromEntries([
 ...state.reads.map(r=>['read:'+storyKey(r.issueDate,r.storyId),r]),
 ...state.days.map(d=>['day:'+d,true]),...Object.entries(state.completions).map(([k,v])=>['completion:'+k,v]),
 ...state.cards.map(c=>['card:'+c.id,c]),...Object.entries(state.reviews).map(([k,v])=>['review:'+k,v])]);
}
export function recordsLearning(records:Records){
 const state=emptyLearning();
 for(const [key,value]of Object.entries(records)){
  if(value===null||!validRecord(key,value))continue;
  const kind=key.slice(0,key.indexOf(':')),id=key.slice(key.indexOf(':')+1);
  if(kind==='read')state.reads.push(readSchema.parse(value));
  if(kind==='card')state.cards.push(cardSchema.parse(value));
  if(kind==='day')state.days.push(id);
  if(kind==='completion')state.completions[id]=value as string;
  if(kind==='review')state.reviews[id]=sessionSchema.parse(value);
 }
 state.days.sort();return state;
}
export function delta(before:Records,after:Records){
 return Object.fromEntries([...new Set([...Object.keys(before),...Object.keys(after)])].filter(k=>JSON.stringify(before[k]??null)!==JSON.stringify(after[k]??null)).map(k=>[k,after[k]??null]));
}
export function settingRecords(key:string,raw:string|null,scope:string,profile='reader-1'):Records{
 try{
 if(key==='dd:learning:v1:'+scope+':'+profile)return learningRecords(parseLearning(raw));
 if(key==='dd-edition:'+scope)return raw?{edition:raw}:{};
 const quiz='dd:quiz:v1:'+scope+':'+profile+':',legacy='dd:'+scope+':'+profile+':';
 const view='dd:view:v1:'+scope+':';if(key.startsWith(view)&&raw)return {['view:'+key.slice(view.length)]:JSON.parse(raw)};
 if(key.startsWith(quiz)&&raw)return {['quiz:'+key.slice(quiz.length)]:JSON.parse(raw)};
 if(key.startsWith(legacy)&&raw==='read')return {['legacy:'+key.slice(legacy.length)]:'read'};
 }catch{}return {};
}
export function newer(a:Operation,b:Operation){return a.changed_at>b.changed_at||a.changed_at===b.changed_at&&a.op_id>b.op_id;}
export function mergeOperations(remote:Operation[],pending:Operation[]){
 const map=new Map(remote.map(o=>[o.key,o]));
 for(const op of pending){const old=map.get(op.key);if(!old||newer(op,old))map.set(op.key,op);}
 return [...map.values()];
}
