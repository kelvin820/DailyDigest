import test from 'node:test';
import assert from 'node:assert/strict';
import {activePlan,canReadDate} from '../lib/reader/access-policy';
import {safeNext,authConfiguration,authEmailAllowed,authTestOnly,authSiteOrigin} from '../lib/auth/config';
import {delta,learningRecords,recordsLearning,settingRecords,validRecord,mergeOperations,type Operation} from '../lib/reader/account-records';
import {emptyLearning,makeCard,setStoryRead} from '../lib/reader/learning';
import {previewIssue} from '../lib/reader/preview';
const today='2026-12-06',latest='2026-12-05';
test('internal email test is server restricted, normalized and separate from public activation',()=>{
 const env={READER_AUTH_TEST_EMAIL:' Alice@Example.test '};
 assert.equal(authTestOnly(env),true);
 assert.equal(authEmailAllowed('ALICE@example.test',env),true);
 for(const email of [null,undefined,'bob@example.test','alice+other@example.test'])assert.equal(authEmailAllowed(email,env),false);
 assert.equal(authTestOnly({}),false);assert.equal(authEmailAllowed('bob@example.test',{}),true);
});
test('auth return origin uses configured URL or Vercel deployment host, never internal localhost',()=>{
 assert.equal(authSiteOrigin('http://localhost:3000/auth/callback',{VERCEL:'1',VERCEL_URL:'preview.vercel.app'}),'https://preview.vercel.app');
 assert.equal(authSiteOrigin('http://localhost:3000',{APP_URL:'https://public.example.test/',VERCEL:'1',VERCEL_URL:'preview.vercel.app'}),'https://public.example.test');
 assert.equal(authSiteOrigin('http://127.0.0.1:4351/login',{}),'http://127.0.0.1:4351');
 assert.throws(()=>authSiteOrigin('https://site.test',{APP_URL:'javascript:alert(1)'}));
 assert.throws(()=>authSiteOrigin('https://site.test',{APP_URL:'https://user:password@site.test'}));
});
test('guest latest; free includes today and six preceding Taipei days; paid/admin all past issues',()=>{
 assert.equal(canReadDate('guest',latest,today,latest),true);
 assert.equal(canReadDate('guest','2026-12-04',today,latest),false);
 assert.equal(canReadDate('free','2026-11-30',today,latest),true);
 assert.equal(canReadDate('free','2026-11-29',today,latest),false);
 assert.equal(canReadDate('free','2026-11-20',today,'2026-11-20'),true);
 for(const plan of ['guest','free','paid','admin'] as const)assert.equal(canReadDate(plan,'2026-12-07',today,latest),false);
 for(const plan of ['paid','admin'] as const)assert.equal(canReadDate(plan,'2026-01-01',today,latest),true);
});
test('only active unexpired server entitlements grant paid access',()=>{
 const now=new Date('2026-12-06T04:00:00Z');
 assert.equal(activePlan(null,now),'free');
 assert.equal(activePlan({plan:'paid',status:'active',paid_until:null},now),'paid');
 assert.equal(activePlan({plan:'paid',status:'active',paid_until:now.toISOString()},now),'free');
 assert.equal(activePlan({plan:'paid',status:'canceled',paid_until:'2027-01-01T00:00:00Z'},now),'free');
});
test('redirects stay internal; configuration cannot mix new URL with old or service keys',()=>{
 for(const unsafe of ['https://evil.test','//evil.test','/\\evil.test','/\t/evil.test','/\n/evil.test'])assert.equal(safeNext(unsafe),'/account');
 assert.equal(safeNext('/issues/2026-12-05?edition=junior'),'/issues/2026-12-05?edition=junior');
 assert.throws(()=>authConfiguration({DAILY_DIGEST_SUPABASE_URL:'https://new.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_old'}));
 assert.throws(()=>authConfiguration({SUPABASE_URL:'https://new.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_secret_bad'}));
 assert.equal(authConfiguration({DAILY_DIGEST_SUPABASE_URL:'https://new.supabase.co',DAILY_DIGEST_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_new'}).key,'sb_publishable_new');
});
test('learning records round trip and delete individual records without replacing other device data',()=>{
 const issue=previewIssue('elementary'),now=new Date('2026-12-06T04:00:00Z');
 const state=setStoryRead(emptyLearning(),issue.issueDate,issue.articles[0],issue.edition,true,now);
 state.cards=[makeCard(issue.articles[0],issue.issueDate,issue.edition,0,now)];state.completions['2026-12-06:s1,s2']=now.toISOString();
 const records=learningRecords(state);assert.deepEqual(recordsLearning(records),state);
 const after={...state,cards:[]},changes=delta(records,learningRecords(after));
 assert.deepEqual(Object.keys(changes),['card:'+state.cards[0].id]);assert.equal(Object.values(changes)[0],null);
 for(const [key,value]of Object.entries(records))assert.equal(validRecord(key,value),true,key);
 assert.equal(validRecord('plan','paid'),false);assert.equal(validRecord('read:wrong',state.reads[0]),false);
});
test('latest tombstones win; independent offline changes survive a merge',()=>{
 const op=(key:string,value:Operation['value'],day:string,id:string):Operation=>({key,value,changed_at:day,op_id:id});
 const older=op('card:x',{id:'x'},'2026-12-01T00:00:00Z','00000000-0000-4000-8000-000000000001');
 const removed=op('card:x',null,'2026-12-02T00:00:00Z','00000000-0000-4000-8000-000000000002');
 const fresh=op('day:2026-12-03',true,'2026-12-03T00:00:00Z','00000000-0000-4000-8000-000000000003');
 assert.deepEqual(mergeOperations([removed],[older,fresh]),[removed,fresh]);
});
test('guest import selects one legacy profile and preserves undated read markers without inventing activity',()=>{
 const key='dd:preview:reader-2:2026-12-05:junior:story';
 assert.deepEqual(settingRecords(key,'read','preview','reader-1'),{});
 assert.deepEqual(settingRecords(key,'read','preview','reader-2'),{'legacy:2026-12-05:junior:story':'read'});
 assert.equal(recordsLearning(settingRecords(key,'read','preview','reader-2')).days.length,0);
});

test('outbox keeps independent keys and an acknowledgement cannot erase a newer local operation',async()=>{
 const {queueChanges,pendingOperations,acknowledgeOperations}=await import('../lib/reader/account-journal');
 const values=new Map<string,string>(),original=Object.getOwnPropertyDescriptor(globalThis,'window');
 const storage={get length(){return values.size;},key:(i:number)=>[...values.keys()][i]??null,getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);},removeItem:(key:string)=>{values.delete(key);}};
 Object.defineProperty(globalThis,'window',{configurable:true,value:Object.assign(new EventTarget(),{localStorage:storage})});
 try{
  const a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002';
  queueChanges(a,{'day:2026-12-01':true});const first=pendingOperations(a);
  queueChanges(a,{'day:2026-12-01':null,'day:2026-12-02':true});queueChanges(b,{'day:2026-12-03':true});
  acknowledgeOperations(a,first);
  assert.equal(pendingOperations(a).length,2);assert.equal(pendingOperations(a).find(o=>o.key==='day:2026-12-01')?.value,null);
  const sent=pendingOperations(a);acknowledgeOperations(a,sent);assert.equal(pendingOperations(a).length,0);assert.equal(pendingOperations(b).length,1);
 }finally{if(original)Object.defineProperty(globalThis,'window',original);else Reflect.deleteProperty(globalThis,'window');}
});
test('views have a canonical key and cannot smuggle another record type',()=>{
 const view={issueDate:today,edition:'junior',storyId:null,viewedAt:'2026-12-06T04:00:00Z'};
 const key='view:'+JSON.stringify([today,'junior',null]);
 assert.equal(validRecord(key,view),true);assert.equal(validRecord('view:someone-else',view),false);
 assert.deepEqual(settingRecords('dd:view:v1:preview:'+key.slice(5),JSON.stringify(view),'preview'),{[key]:view});
});
