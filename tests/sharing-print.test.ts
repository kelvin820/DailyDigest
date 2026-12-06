import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {storySharePath,lineShareUrl} from '../lib/reader/sharing';
import {collectWeeklyVocabulary,weekDates,weeklyRange} from '../lib/reader/weekly-vocabulary';
import {prepareWeeklyVocabulary,renderWeeklyVocabularyEdition,weeklyVocabularyKey,type WeeklyVocabularyJob} from '../lib/editorial/weekly-vocabulary';
import {publicationCatalog} from '../lib/publications/catalog';
import type {DocumentStore} from '../lib/editorial/web-store';
import {editionKeys} from '../config/editions';
const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
const issues=weekDates('2026-11-29').flatMap(date=>packet.editions.map(e=>({...structuredClone(e),issueDate:date,reviewCopy:false,isDemo:false,publishedAt:date+'T04:00:00Z'})));
class Memory implements DocumentStore{
 rows=new Map<string,unknown>();async get<T>(key:string){return structuredClone(this.rows.get(key)??null) as T|null;}async create<T extends {version:number}>(key:string,value:T){if(this.rows.has(key))return false;this.rows.set(key,structuredClone(value));return true;}async compare<T extends {version:number}>(key:string,version:number,value:T){if((this.rows.get(key) as T)?.version!==version)return false;this.rows.set(key,structuredClone(value));return true;}async list<T>(){return [...this.rows.values()] as T[];}
}
test('share URLs preserve grade and exact story; LINE gets only the canonical issue URL',()=>{
 const path=storySharePath('2026-12-05','junior','a & b');assert.equal(path,'/issues/2026-12-05?edition=junior#story-a%20%26%20b');
 const url=new URL(lineShareUrl('https://example.com'+path));assert.equal(url.origin,'https://social-plugins.line.me');assert.equal(url.searchParams.get('url'),'https://example.com'+path);
});
test('weekly vocabulary takes actual Monday–Sunday releases, all 56 words, highest revision and no preview',()=>{
 assert.deepEqual(weeklyRange('2026-11-29'),{weekStart:'2026-11-23',weekEnd:'2026-11-29'});assert.throws(()=>weeklyRange('2026-11-28'),/SUNDAY/);
 const old={...structuredClone(issues[0]),revision:issues[0].revision-1},draft={...structuredClone(issues[0]),issueDate:'2026-11-22',reviewCopy:true};
 const out=collectWeeklyVocabulary('2026-11-29',[old,...issues,draft]);for(const e of editionKeys){assert.equal(out.editions[e].dates.length,7);assert.equal(out.editions[e].words.length,56);}
 const one=collectWeeklyVocabulary('2026-11-29',[{...issues[0],reviewCopy:true},issues[1]]);assert.equal(one.editions.elementary.words.length,0);assert.equal(one.editions.junior.words.length,8);
});
test('weekly output freezes one snapshot and retries only missing PDFs without touching issues',async()=>{
 const store=new Memory();for(const date of weekDates('2026-11-29'))store.rows.set('dayday:web:v1:release:'+date,{version:1,approvalMethod:'scheduled_auto',editions:issues.filter(i=>i.issueDate===date)});
 const before=JSON.stringify([...store.rows.values()]),job=await prepareWeeklyVocabulary(store,'2026-11-29');assert.equal(job.snapshot.editions.elementary.words.length,56);
 let calls=0,uploads=0,fail=true;const deps={render:async()=>{calls++;return {bytes:Buffer.from('fixture-pdf'),pages:5};},upload:async()=>{uploads++;if(fail){fail=false;throw Error('Synthetic upload failure');}}};
 await assert.rejects(renderWeeklyVocabularyEdition(store,'2026-11-29','elementary',deps),/upload/);await renderWeeklyVocabularyEdition(store,'2026-11-29','elementary',deps);
 await renderWeeklyVocabularyEdition(store,'2026-11-29','elementary',deps);assert.equal(calls,2);assert.equal(uploads,2);
 await renderWeeklyVocabularyEdition(store,'2026-11-29','junior',deps);await renderWeeklyVocabularyEdition(store,'2026-11-29','senior',deps);
 const done=(await store.get<WeeklyVocabularyJob>(weeklyVocabularyKey('2026-11-29')))!;assert.equal(done.status,'ready');assert.equal(done.files.elementary!.sha256,createHash('sha256').update('fixture-pdf').digest('hex'));
 assert.equal(JSON.stringify([...store.rows].filter(([key])=>key.includes('release:')).map(([,v])=>v)),before);
 store.rows.delete('dayday:web:v1:release:2026-11-29');assert.deepEqual((await prepareWeeklyVocabulary(store,'2026-11-29')).snapshot,job.snapshot);
});
test('overlapping weekly deliveries keep their PDF bytes bound to the correct receipt',async()=>{
 const store=new Memory();for(const date of weekDates('2026-11-29'))store.rows.set('dayday:web:v1:release:'+date,{version:1,approvalMethod:'scheduled_auto',editions:issues.filter(i=>i.issueDate===date)});
 await prepareWeeklyVocabulary(store,'2026-11-29');const files=new Map<string,Buffer>();let calls=0;
 const deps={render:async()=>({bytes:Buffer.from('parallel PDF '+ ++calls),pages:6}),upload:async(path:string,bytes:Buffer)=>{files.set(path,bytes);}};
 await Promise.all([renderWeeklyVocabularyEdition(store,'2026-11-29','elementary',deps),renderWeeklyVocabularyEdition(store,'2026-11-29','elementary',deps)]);
 const result=(await store.get<WeeklyVocabularyJob>(weeklyVocabularyKey('2026-11-29')))!.files.elementary!;
 assert.equal(files.size,2);assert.equal(createHash('sha256').update(files.get(result.path)!).digest('hex'),result.sha256);
});
