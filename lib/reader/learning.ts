import {z} from 'zod';
import type {ArticleView} from '../schemas/edition';
import type {Edition} from '../../config/editions';
import {containsTerm, sentences} from '../content/core.mjs';

const daySchema=z.iso.date();
const categorySchema=z.enum(['world','business','technology','culture','nature','science']);
const editionSchema=z.enum(['elementary','junior','senior']);
export const readSchema=z.object({issueDate:daySchema,storyId:z.string().min(1),category:categorySchema,
  edition:editionSchema,readAt:z.iso.datetime(),localDate:daySchema});
export const cardSchema=z.object({id:z.string().min(1),term:z.string().min(1),definitionEn:z.string().min(1),
  definitionZh:z.string().min(1),storyDate:daySchema,storyId:z.string().min(1),edition:editionSchema,
  headline:z.string(),example:z.string(),addedAt:z.iso.datetime(),box:z.union([z.literal(1),z.literal(2),z.literal(3)]),nextReview:daySchema});
export const sessionSchema=z.object({queue:z.array(z.string()).max(10),done:z.array(z.string()).max(10)});
export type ReadingActivity=z.infer<typeof readSchema>;
export type VocabCard=z.infer<typeof cardSchema>;
export type LearningState={version:1;reads:ReadingActivity[];days:string[];completions:Record<string,string>;
  cards:VocabCard[];reviews:Record<string,z.infer<typeof sessionSchema>>};
export type StorySummary={issueDate:string;storyId:string;headline:string;category:ArticleView['category']};
export const categoryLabels:Record<ArticleView['category'],string>={science:'Science',culture:'Culture',technology:'Technology',world:'World & Politics',nature:'Nature',business:'Business'};
export const categoryOrder=Object.keys(categoryLabels) as ArticleView['category'][];
export const learningKey=(scope:string,profile:string)=>`dd:learning:v1:${scope}:${profile}`;
export const storyKey=(issueDate:string,storyId:string)=>issueDate+':'+storyId;
export const emptyLearning=():LearningState=>({version:1,reads:[],days:[],completions:{},cards:[],reviews:{}});

// Device-local calendar arithmetic uses noon/UTC dates, never 24-hour DST offsets.
export function localDay(now=new Date()){
  return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
}
export function shiftDay(day:string,offset:number){
  const date=new Date(day+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+offset);return date.toISOString().slice(0,10);
}
export function weekStart(day:string){const weekday=new Date(day+'T12:00:00Z').getUTCDay();return shiftDay(day,-((weekday+6)%7));}
export function parseLearning(raw:string|null):LearningState{
  const clean=emptyLearning();if(!raw)return clean;
  try{
    const value=JSON.parse(raw);if(!value||value.version!==1)return clean;
    if(Array.isArray(value.reads))clean.reads=value.reads.flatMap((v:unknown)=>{const p=readSchema.safeParse(v);return p.success?[p.data]:[];});
    if(Array.isArray(value.cards))clean.cards=value.cards.flatMap((v:unknown)=>{const p=cardSchema.safeParse(v);return p.success?[p.data]:[];});
    if(Array.isArray(value.days))clean.days=[...new Set<string>(value.days.filter((v:unknown)=>daySchema.safeParse(v).success))].sort();
    if(value.completions&&typeof value.completions==='object')for(const [k,v] of Object.entries(value.completions))if(z.iso.datetime().safeParse(v).success)clean.completions[k]=v as string;
    if(value.reviews&&typeof value.reviews==='object')for(const [k,v] of Object.entries(value.reviews)){
      const p=sessionSchema.safeParse(v);if(daySchema.safeParse(k).success&&p.success)clean.reviews[k]={queue:[...new Set(p.data.queue)],done:[...new Set(p.data.done)]};
    }
    return clean;
  }catch{return clean;}
}
export function streak(days:string[],today:string){
  const sorted=[...new Set(days.filter(d=>d<=today))].sort();let best=0,run=0,previous='';
  for(const day of sorted){run=previous&&shiftDay(previous,1)===day?run+1:1;best=Math.max(best,run);previous=day;}
  let count=0,cursor=sorted.includes(today)?today:shiftDay(today,-1);const known=new Set(sorted);
  while(known.has(cursor)){count++;cursor=shiftDay(cursor,-1);}
  return {count,best,checkedIn:known.has(today),milestone:known.has(today)&&[3,7,14,30].includes(count)?count:null};
}
export function setStoryRead(state:LearningState,issueDate:string,article:ArticleView,edition:Edition,read:boolean,now:Date){
  const key=storyKey(issueDate,article.storyId),old=state.reads.find(r=>storyKey(r.issueDate,r.storyId)===key);
  const reads=state.reads.filter(r=>storyKey(r.issueDate,r.storyId)!==key),day=localDay(now);
  if(read)reads.push(old??{issueDate,storyId:article.storyId,category:article.category,edition,readAt:now.toISOString(),localDate:day});
  return {...state,reads,days:read?[...new Set([...state.days,day])].sort():state.days};
}
export const cardId=(term:string,meaning:string)=>JSON.stringify([term.toLowerCase().trim().replace(/\s+/g,' '),meaning.trim()]);
export function makeCard(article:ArticleView,issueDate:string,edition:Edition,index:number,now:Date):VocabCard{
  const v=article.vocabulary[index],body=article.bodyParagraphs.join(' ');
  return {id:cardId(v.term,v.meaningZhHant),term:v.term,definitionEn:v.definitionEn,definitionZh:v.meaningZhHant,
    storyDate:issueDate,storyId:article.storyId,edition,headline:article.headline,
    example:sentences(body).find((s:string)=>containsTerm(s,v.term))||'',addedAt:now.toISOString(),box:1,nextReview:shiftDay(localDay(now),1)};
}
export function makeCustomCard(article:ArticleView,issueDate:string,edition:Edition,item:{term:string;definitionEn:string;meaningZhHant:string;example?:string},now:Date):VocabCard{
  const term=item.term.trim(),meaning=item.meaningZhHant.trim(),body=article.bodyParagraphs.join(' ');
  const example=(item.example?.trim()||sentences(body).find((s:string)=>containsTerm(s,term))||'').slice(0,500);
  return {id:cardId(term,meaning),term,definitionEn:item.definitionEn.trim(),definitionZh:meaning,
    storyDate:issueDate,storyId:article.storyId,edition,headline:article.headline,
    example,addedAt:now.toISOString(),box:1,nextReview:shiftDay(localDay(now),1)};
}
export function dueCards(state:LearningState,today:string){return state.cards.filter(c=>c.nextReview<=today).sort((a,b)=>a.nextReview.localeCompare(b.nextReview)||a.addedAt.localeCompare(b.addedAt)||a.id.localeCompare(b.id));}
export function beginReview(state:LearningState,today:string):LearningState{
  if(state.reviews[today])return state;
  // Freeze the day's ten-card queue. Refreshing, deleting or adding cards cannot reset the cap.
  const reviews=Object.fromEntries(Object.entries(state.reviews).filter(([d])=>d>=shiftDay(today,-14)));
  return {...state,reviews:{...reviews,[today]:{queue:dueCards(state,today).slice(0,10).map(c=>c.id),done:[]}}};
}
export function answerReview(state:LearningState,id:string,remembered:boolean,today:string):LearningState{
  const session=state.reviews[today],card=state.cards.find(c=>c.id===id);
  if(!session||!card||!session.queue.includes(id)||session.done.includes(id)||session.done.length>=10)return state;
  const box=remembered?Math.min(3,card.box+1) as VocabCard['box']:1;
  return {...state,cards:state.cards.map(c=>c.id===id?{...c,box,nextReview:shiftDay(today,box===1?1:box===2?3:7)}:c),
    reviews:{...state.reviews,[today]:{...session,done:[...session.done,id]}}};
}
export function weeklySummary(state:LearningState,today:string){
  const start=weekStart(today),end=shiftDay(start,7),reads=state.reads.filter(r=>r.localDate>=start&&r.localDate<end&&r.localDate<=today);
  const counts=new Map(categoryOrder.map(c=>[c,reads.filter(r=>r.category===c).length]));
  const favourite=categoryOrder.reduce<ArticleView['category']|null>((best,c)=>(counts.get(c)||0)>(best?counts.get(best)||0:0)?c:best,null);
  return {readCount:new Set(reads.map(r=>storyKey(r.issueDate,r.storyId))).size,
    savedCount:state.cards.filter(c=>{const d=localDay(new Date(c.addedAt));return d>=start&&d<end&&d<=today;}).length,favourite};
}
export function recommendStories(index:StorySummary[],state:LearningState,today:string,issueDate:string,category:ArticleView['category']|null){
  if(!category)return [];
  const read=new Set(state.reads.map(r=>storyKey(r.issueDate,r.storyId))),seen=new Set<string>();
  return index.filter(s=>{
    if(s.issueDate>=issueDate||s.issueDate>today||s.category!==category||read.has(storyKey(s.issueDate,s.storyId))||seen.has(s.storyId))return false;
    seen.add(s.storyId);return true;
  }).sort((a,b)=>b.issueDate.localeCompare(a.issueDate)||a.storyId.localeCompare(b.storyId)).slice(0,2);
}
