import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demoIssue} from '../fixtures/issue';
import {renderArticle,renderFigure} from '../lib/render.mjs';
import {publishedWebImagePath} from '../lib/editorial/published-images';
import type {WebRelease} from '../lib/editorial/web-types';

const id='a'.repeat(64),date='2026-12-08';
function article(){const a=structuredClone(demoIssue('elementary').articles[0]);a.image={...a.image,assetId:id,kind:'generated_illustration',rendition:{webPath:`/api/editorial/assets/${id}/web`,printPath:`/api/editorial/assets/${id}/print`,width:1024,height:1024}};return a;}
function release(){return {approvalMethod:'scheduled_auto',editions:['elementary','junior','senior'].map(()=>({...demoIssue('elementary'),isDemo:false,reviewCopy:false,articles:[article()]}))} as WebRelease;}

test('public images require a complete approved release containing the exact asset reference',()=>{
 assert.equal(publishedWebImagePath(release(),id),`web-assets/${id}-web.webp`);
 assert.equal(publishedWebImagePath(null,id),null);
 assert.equal(publishedWebImagePath(release(),'b'.repeat(64)),null);
 assert.equal(publishedWebImagePath(release(),'../secret'),null);
 const pending=release();pending.approvalMethod='pending' as WebRelease['approvalMethod'];assert.equal(publishedWebImagePath(pending,id),null);
 const partial=release();partial.editions=partial.editions.slice(0,2);assert.equal(publishedWebImagePath(partial,id),null);
 const privateCopy=release();for(const issue of privateCopy.editions)issue.reviewCopy=true;assert.equal(publishedWebImagePath(privateCopy,id),null);
 const wrongReference=release();for(const issue of wrongReference.editions)issue.articles[0].image.rendition!.webPath=`/api/editorial/assets/${'b'.repeat(64)}/web`;assert.equal(publishedWebImagePath(wrongReference,id),null);
});

test('reader images use the published issue path, load the lead image first, and leave print bytes on the original path',()=>{
 const a=article(),options={issueDate:date,imagePriority:true};
 const first=renderArticle(a,false,options);
 assert.match(first,new RegExp(`/api/issues/${date}/images/${id}`));
 assert.match(first,/loading="eager" fetchpriority="high"/);
 assert.match(first,/width="1024" height="1024"/);
 assert.match(renderFigure({...a,order:3},false,{issueDate:date}),/loading="lazy"/);
 assert.match(renderFigure({...a,order:3},false,options),/fetchpriority="high"/,'an enlarged third story is also above the fold');
 const print=renderFigure(a,true,options);assert.ok(print.includes(`/api/editorial/assets/${id}/print`));assert.doesNotMatch(print,/loading=|fetchpriority=|\/images\//);
 assert.ok(renderFigure(a).includes(`/api/editorial/assets/${id}/web`),'private previews keep their authenticated asset path');
});
