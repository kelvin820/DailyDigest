import {createHash} from 'node:crypto';
import {editionKeys,type Edition} from '../../config/editions';
import {publishedIssue} from '../publications/catalog';
import {editionSchema} from '../schemas/edition';
import {collectWeeklyVocabulary,weekDates,weeklyRange,type WeeklyVocabulary} from '../reader/weekly-vocabulary';
import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';
import type {WebRelease} from './web-types';
export type WeeklyFile={path:string;sha256:string;pages:number;bytes:number};
export type WeeklyVocabularySummary={weekStart:string;weekEnd:string;counts:Record<Edition,{issues:number;words:number}>};
export type WeeklyVocabularyJob={version:number;status:'preparing'|'ready'|'empty';createdAt:string;summary:WeeklyVocabularySummary;snapshot:WeeklyVocabulary;fingerprint:string;files:Partial<Record<Edition,WeeklyFile>>};
export const weeklyVocabularyPrefix=WEB_PREFIX+'weekly-vocabulary:';
export const weeklyVocabularyKey=(sunday:string)=>{weeklyRange(sunday);return weeklyVocabularyPrefix+sunday;};
export async function prepareWeeklyVocabulary(store:DocumentStore,sunday:string){
 const key=weeklyVocabularyKey(sunday),old=await store.get<WeeklyVocabularyJob>(key);if(old)return old;
 const groups=await Promise.all(weekDates(sunday).map(async date=>{
  const release=await store.get<WebRelease>(WEB_PREFIX+'release:'+date);
  if(release&&(release.approvalMethod==='web_manual'||release.approvalMethod==='scheduled_auto'))return release.editions.map(i=>editionSchema.parse(i));
  return editionKeys.flatMap(e=>{const issue=publishedIssue(e,date);return issue?[issue]:[];});
 }));
 const snapshot=collectWeeklyVocabulary(sunday,groups.flat()),summary:WeeklyVocabularySummary={weekStart:snapshot.weekStart,weekEnd:snapshot.weekEnd,counts:Object.fromEntries(editionKeys.map(e=>[e,{issues:snapshot.editions[e].dates.length,words:snapshot.editions[e].words.length}])) as WeeklyVocabularySummary['counts']},job:WeeklyVocabularyJob={version:1,status:editionKeys.some(e=>snapshot.editions[e].words.length)?'preparing':'empty',createdAt:new Date().toISOString(),summary,snapshot,fingerprint:createHash('sha256').update(JSON.stringify(snapshot)).digest('hex'),files:{}};
 if(!await store.create(key,job))return (await store.get<WeeklyVocabularyJob>(key))!;return job;
}
export async function renderWeeklyVocabularyEdition(store:DocumentStore,sunday:string,edition:Edition,deps:{render:(snapshot:WeeklyVocabulary,edition:Edition)=>Promise<{bytes:Buffer;pages:number}>;upload:(path:string,bytes:Buffer)=>Promise<void>}){
 const key=weeklyVocabularyKey(sunday),job=await store.get<WeeklyVocabularyJob>(key);if(!job)throw Error('WEEKLY_NOT_PREPARED');
 if(job.status==='empty'||job.files[edition])return job;
 const output=await deps.render(job.snapshot,edition);if(!output.pages||output.bytes.length>4_000_000)throw Error('WEEKLY_PDF_INVALID');
 const sha256=createHash('sha256').update(output.bytes).digest('hex');
 // Concurrent delivery must never overwrite the bytes named by another receipt.
 const file:WeeklyFile={path:`weekly-vocabulary/${sunday}/${job.fingerprint}/${edition}-${sha256}.pdf`,sha256,pages:output.pages,bytes:output.bytes.length};
 await deps.upload(file.path,output.bytes);
 return changeDocument<WeeklyVocabularyJob>(store,key,()=>{throw Error('WEEKLY_NOT_PREPARED');},current=>{
  if(current.fingerprint!==job.fingerprint)throw Error('WEEKLY_SOURCE_CHANGED');current.files[edition]=file;
  if(editionKeys.every(e=>current.files[e]))current.status='ready';
 });
}
