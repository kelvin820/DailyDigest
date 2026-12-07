import test from 'node:test';
import assert from 'node:assert/strict';
import {completedArticleCount} from '../lib/editorial/article-progress';
import {publicationCatalog} from '../lib/publications/catalog';
import {hash} from '../lib/pipeline/state.mjs';
import type {Checkpoint} from '../lib/editorial/web-types';

const packet=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;
function accepted(edition=packet.editions[0]){
 return Object.fromEntries(edition.articles.map(article=>{
  const review=packet.reviews.find(r=>r.storyId===article.storyId&&r.edition===edition.edition)!;
  const {storyId:_storyId,edition:_edition,...assessment}=review;
  const output={article,review:assessment};
  return [`${article.storyId}:${edition.edition}:accepted:0`,{status:'success' as const,inputHash:hash({}),output,outputHash:hash(output)}];
 }));
}

test('a stopped job reports four saved reviewed articles before any complete edition exists',()=>{
 const checkpoints=accepted(),job={facts:packet.facts,editions:[],checkpoints};
 const before=JSON.stringify(job);
 assert.equal(completedArticleCount(job),4);
 assert.equal(JSON.stringify(job),before);
 // Writers and repeated review attempts are not extra finished articles.
 const first=Object.values(checkpoints)[0];
 checkpoints['unrelated:junior:writer:0']=first;
 checkpoints[`${packet.facts[0].story_id}:junior:review:0`]=first;
 assert.equal(completedArticleCount(job),4);
});

test('assembly and legacy jobs retain twelve articles without counting checkpoints twice',()=>{
 const checkpoints=Object.assign({},...packet.editions.map(e=>accepted(e)));
 assert.equal(completedArticleCount({facts:packet.facts,editions:packet.editions,checkpoints}),12);
 assert.equal(completedArticleCount({facts:packet.facts,editions:packet.editions}),12);
 assert.equal(completedArticleCount({facts:packet.facts,editions:[]}),0);
});

test('corrupt, failed, mismatched and unaccepted checkpoints do not inflate progress',()=>{
 const checkpoints:Record<string,Checkpoint>=accepted(),keys=Object.keys(checkpoints);
 checkpoints[keys[0]].outputHash='corrupt';
 checkpoints[keys[1]].status='failed' as 'success';
 checkpoints[keys[2]].output=checkpoints[keys[3]].output;
 checkpoints[keys[2]].outputHash=hash(checkpoints[keys[2]].output);
 const last=checkpoints[keys[3]].output as {review:{factual_status:string}};
 last.review.factual_status='fail';checkpoints[keys[3]].outputHash=hash(last);
 assert.equal(completedArticleCount({facts:packet.facts,editions:[],checkpoints}),0);
});
