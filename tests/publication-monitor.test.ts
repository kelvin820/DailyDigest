import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluatePublicationMonitor} from '../lib/editorial/publication-monitor';
import type {publicationStatus} from '../lib/editorial/publication-status';
type Status=Awaited<ReturnType<typeof publicationStatus>>;
const date='2026-12-08',deadline=date+'T04:00:00.000Z';
const at=(time:string)=>Date.parse(date+'T'+time+':00+08:00');
const state=(status:string):Status=>({date,status,deadline});

test('normal overnight and morning preparation stays healthy; 11:10 readiness and 12:05 publication are enforced',()=>{
 assert.equal(evaluatePublicationMonitor(state('not_due'),at('00:15')).healthy,true);
 assert.equal(evaluatePublicationMonitor(state('preparing'),at('10:59')).healthy,true);
 assert.equal(evaluatePublicationMonitor(state('preparing'),at('11:09')).healthy,true);
 assert.equal(evaluatePublicationMonitor(state('preparing'),at('11:10')).healthy,false);
 assert.equal(evaluatePublicationMonitor(state('ready'),at('11:10')).healthy,true);
 assert.equal(evaluatePublicationMonitor(state('ready'),at('12:04')).healthy,true);
 assert.equal(evaluatePublicationMonitor(state('ready'),at('12:05')).reason,'publication_overdue');
 assert.equal(evaluatePublicationMonitor(state('delayed'),at('12:05')).healthy,false);
});
test('actionable generation blockers and disabled automation trigger alerts without waiting for noon',()=>{
 assert.equal(evaluatePublicationMonitor(state('action_required'),at('09:20')).healthy,false);
 assert.equal(evaluatePublicationMonitor(state('disabled'),at('00:15')).healthy,false);
 assert.equal(evaluatePublicationMonitor({...state('ready'),deadline:'invalid'},at('11:10')).healthy,false);
});
test('late but complete publication recovers the outage while preserving the missed deadline; incomplete publication does not',()=>{
 const published:Status={date,status:'published',deadline,publishedAt:date+'T04:20:00Z',onTime:false,counts:{articles:12,images:12,questions:36,pdfs:6,twoPagePdfs:6}};
 const result=evaluatePublicationMonitor(published,at('12:25'));
 assert.equal(result.healthy,true);assert.equal(result.reason,'published_late_recovered');assert.equal(result.onTime,false);
 for(const key of ['articles','images'] as const)assert.equal(evaluatePublicationMonitor({...published,counts:{...published.counts!,[key]:0}},at('12:25')).healthy,false,key);
 assert.equal(evaluatePublicationMonitor({...published,counts:{...published.counts!,questions:0}},at('12:25')).healthy,true);
 assert.equal(evaluatePublicationMonitor({...published,counts:{...published.counts!,questions:0,pdfs:0,twoPagePdfs:0}},at('12:25')).healthy,true);
 assert.equal(evaluatePublicationMonitor({...published,onTime:true},at('12:25')).reason,'published_on_time');
});
