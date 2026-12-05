import {z} from 'zod';
import {editionKeys,type Edition} from '../../config/editions';
import type {EditionView} from '../schemas/edition';
import {shiftDay,weekStart} from './learning';
export type WeeklyWord={term:string;definitionEn:string;definitionZh:string;date:string;storyId:string;headline:string};
export type WeeklyVocabulary={weekStart:string;weekEnd:string;editions:Record<Edition,{dates:string[];words:WeeklyWord[]}>};
export function weeklyRange(sunday:string){
 z.iso.date().parse(sunday);if(new Date(sunday+'T12:00:00Z').getUTCDay()!==0)throw Error('WEEK_END_NOT_SUNDAY');
 return {weekStart:weekStart(sunday),weekEnd:sunday};
}
export function sundayOnDate(date:string){z.iso.date().parse(date);return new Date(date+'T12:00:00Z').getUTCDay()===0;}
export function weekDates(sunday:string){const range=weeklyRange(sunday);return Array.from({length:7},(_,i)=>shiftDay(range.weekStart,i));}
export function collectWeeklyVocabulary(sunday:string,issues:EditionView[]):WeeklyVocabulary{
 const range=weeklyRange(sunday),dates=new Set(weekDates(sunday));
 return {...range,editions:Object.fromEntries(editionKeys.map(edition=>{
  const selected=new Map<string,EditionView>();
  for(const issue of issues){if(issue.edition!==edition||!dates.has(issue.issueDate)||issue.isDemo||issue.reviewCopy||!issue.publishedAt)continue;const old=selected.get(issue.issueDate);if(!old||issue.revision>old.revision)selected.set(issue.issueDate,issue);}
  const ordered=[...selected.values()].sort((a,b)=>a.issueDate.localeCompare(b.issueDate));
  return [edition,{dates:ordered.map(i=>i.issueDate),words:ordered.flatMap(i=>i.articles.flatMap(a=>a.vocabulary.map(v=>({term:v.term,definitionEn:v.definitionEn,definitionZh:v.meaningZhHant,date:i.issueDate,storyId:a.storyId,headline:a.headline}))))}];
 })) as WeeklyVocabulary['editions']};
}
