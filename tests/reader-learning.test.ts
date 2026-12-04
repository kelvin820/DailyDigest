import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyLearning,parseLearning,localDay,shiftDay,weekStart,streak,setStoryRead,makeCard,cardId,beginReview,answerReview,weeklySummary,recommendStories,learningKey,type StorySummary} from '../lib/reader/learning';
import {previewIssue} from '../lib/reader/preview';
const article=previewIssue('elementary').articles[0];
const now=new Date('2026-12-05T04:00:00Z');

test('local calendar arithmetic crosses month/year/leap boundaries and starts weeks on Monday',()=>{
  assert.equal(shiftDay('2026-12-31',1),'2027-01-01');assert.equal(shiftDay('2028-03-01',-1),'2028-02-29');
  assert.equal(weekStart('2026-12-06'),'2026-11-30');assert.equal(weekStart('2026-12-07'),'2026-12-07');
  assert.equal(localDay(new Date(2026,11,5,23,59)),'2026-12-05');
});
test('streak deduplicates daily actions, preserves yesterday until today ends, and resets after a gap',()=>{
  const days=['2026-12-01','2026-12-01','2026-12-02','2026-12-03'];
  assert.deepEqual(streak(days,'2026-12-03'),{count:3,best:3,checkedIn:true,milestone:3});
  assert.equal(streak(days,'2026-12-04').count,3);assert.equal(streak(days,'2026-12-05').count,0);
  assert.deepEqual(streak([...days,'2026-12-05'],'2026-12-05'),{count:1,best:3,checkedIn:true,milestone:null});
  assert.equal(streak([...days,'2027-01-01'],'2026-12-03').best,3);
});
test('legacy/corrupt/cleared storage never invents historical activity or crashes',()=>{
  assert.deepEqual(parseLearning(null),emptyLearning());assert.deepEqual(parseLearning('{broken'),emptyLearning());
  assert.deepEqual(parseLearning('{"version":2,"reads":[]}'),emptyLearning());
  const saved={...emptyLearning(),days:['2026-12-01','invalid'],cards:[makeCard(article,'2026-11-19','elementary',0,now),{term:'bad'}]};
  const restored=parseLearning(JSON.stringify(saved));assert.equal(restored.cards.length,1);assert.deepEqual(restored.days,['2026-12-01']);
});
test('profiles and scopes have independent learning keys',()=>{
  assert.notEqual(learningKey('preview','reader-1'),learningKey('preview','reader-2'));
  assert.notEqual(learningKey('preview','reader-1'),learningKey('demo','reader-1'));
});
test('reading old news counts on the actual day, and levels do not double count a story',()=>{
  let state=setStoryRead(emptyLearning(),'2026-11-19',article,'elementary',true,now);
  state=setStoryRead(state,'2026-11-19',article,'junior',true,new Date(now.valueOf()+1000));
  assert.equal(state.reads.length,1);assert.equal(state.reads[0].localDate,localDay(now));
  assert.equal(state.reads[0].readAt,now.toISOString());assert.equal(state.days.length,1);
  assert.equal(weeklySummary(state,localDay(now)).readCount,1);
  state=setStoryRead(state,'2026-11-19',article,'junior',false,now);
  assert.equal(state.reads.length,0);assert.equal(state.days.length,1); // a completed daily check-in is an achievement
});
test('cards use exact source sentences and same-term same-sense identity',()=>{
  const card=makeCard(article,'2026-11-19','elementary',0,now);
  assert.ok(card.example);assert.ok(article.bodyParagraphs.join(' ').includes(card.example));
  assert.equal(card.nextReview,shiftDay(localDay(now),1));assert.equal(card.box,1);
  assert.equal(cardId('  SCHOOL ','學校'),cardId('school','學校'));assert.notEqual(cardId('school','學校'),cardId('school','魚群'));
});
test('review moves boxes at 3/7 day intervals and forgotten terms return tomorrow',()=>{
  let state=emptyLearning(),day=localDay(now);const card={...makeCard(article,'2026-11-19','elementary',0,now),nextReview:day};state.cards=[card];
  state=answerReview(beginReview(state,day),card.id,true,day);assert.equal(state.cards[0].box,2);assert.equal(state.cards[0].nextReview,shiftDay(day,3));
  day=shiftDay(day,3);state=answerReview(beginReview(state,day),card.id,true,day);assert.equal(state.cards[0].box,3);assert.equal(state.cards[0].nextReview,shiftDay(day,7));
  day=shiftDay(day,7);state=answerReview(beginReview(state,day),card.id,false,day);assert.equal(state.cards[0].box,1);assert.equal(state.cards[0].nextReview,shiftDay(day,1));
});
test('ten-card daily review limit survives refresh, repeated answers, deletion and added cards',()=>{
  const day=localDay(now);let state=emptyLearning();
  state.cards=Array.from({length:11},(_,i)=>({...makeCard(article,'2026-11-19','elementary',0,now),id:'card-'+i,nextReview:shiftDay(day,-i)}));
  state=beginReview(state,day);const queue=state.reviews[day].queue;assert.equal(queue.length,10);assert.equal(queue[0],'card-10');
  for(const id of queue)state=answerReview(state,id,true,day);
  state=parseLearning(JSON.stringify(state));state=beginReview(state,day);
  assert.equal(state.reviews[day].done.length,10);assert.equal(state.cards.find(c=>c.id==='card-0')?.box,1);
  const unchanged=JSON.stringify(state);state=answerReview(state,'card-0',true,day);assert.equal(JSON.stringify(state),unchanged);
  state=answerReview(state,queue[0],false,day);assert.equal(JSON.stringify(state),unchanged);
  state.cards=state.cards.filter(c=>c.id!==queue[0]);assert.deepEqual(beginReview(state,day).reviews[day].queue,queue);
  const tomorrow=shiftDay(day,1);assert.ok(beginReview(state,tomorrow).reviews[tomorrow].queue.includes('card-0'));
});
test('weekly summary uses real timestamps, stable category ties, and resets at Monday',()=>{
  let state=emptyLearning();state=setStoryRead(state,'2026-11-19',{...article,category:'science'},'elementary',true,now);
  state=setStoryRead(state,'2026-11-20',{...article,storyId:'other',category:'culture'},'junior',true,now);
  state.cards=[makeCard(article,'2026-11-19','elementary',0,now)];
  assert.deepEqual(weeklySummary(state,localDay(now)),{readCount:2,savedCount:1,favourite:'science'});
  assert.deepEqual(weeklySummary(state,'2026-12-07'),{readCount:0,savedCount:0,favourite:null});
});
test('recommendations exclude current/future issues, read articles, and duplicate story ids',()=>{
  const index:StorySummary[]=Array.from({length:6},(_,i)=>({issueDate:`2026-12-0${i+1}`,storyId:'s'+i,headline:'Headline '+i,category:'science'}));
  index.push({...index[1],issueDate:'2026-12-01'});
  const state=setStoryRead(emptyLearning(),'2026-12-04',{...article,storyId:'s3',category:'science'},'elementary',true,now);
  assert.deepEqual(recommendStories(index,state,'2026-12-05','2026-12-05','science').map(s=>s.storyId),['s2','s1']);
  assert.deepEqual(recommendStories(index,state,'2026-12-05','2026-12-05',null),[]);
});
