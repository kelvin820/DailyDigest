// Isolated browser regression. Local fixture content only, no model calls or cloud writes.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {PDFDocument} from 'pdf-lib';
import {localDay,shiftDay} from '../lib/reader/learning.ts';
const origin=process.env.DD_QA_ORIGIN||'http://127.0.0.1:4328';
assert.equal(new URL(origin).hostname,'127.0.0.1','This test writes only isolated local browser storage.');
const target='output/reader-learning-qa';await mkdir(target,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.DD_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
const errors=[],mutations=[],checks=[];let context;
try{
 context=await browser.newContext({timezoneId:'Asia/Taipei'});const page=await context.newPage();
 page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/')&&r.method()!=='GET')mutations.push(r.url());});
 const {issue}=await fetch(origin+'/api/issues/latest?edition=elementary').then(r=>r.json());
 assert.equal(issue.articles.length,4);const key='dd:learning:v1:preview:reader-1',day=localDay();
 const stories=['science','culture','technology','world','nature','business'].flatMap(category=>[1,2,3].map(n=>({issueDate:shiftDay(issue.issueDate,-n),storyId:category+'-'+n,headline:category+' recommended story '+n,category})));
 await page.route('**/api/reader/library?*',route=>route.fulfill({json:{stories}}));
 await page.goto(origin+'/?edition=elementary');await page.getByLabel('本機讀者',{exact:true}).waitFor();
 await page.evaluate(({date,id,key,days})=>{
  localStorage.clear();localStorage.setItem(`dd:preview:reader-1:${date}:junior:${id}`,'read');
  localStorage.setItem(key,JSON.stringify({version:1,reads:[],days,completions:{},cards:[],reviews:{}}));
 },{date:issue.issueDate,id:issue.articles[0].storyId,key,days:[shiftDay(day,-2),shiftDay(day,-1)]});
 await page.reload();await page.waitForFunction(()=>document.querySelector('progress')?.value===1);
 assert.equal(await page.locator('.weekly-stats').count(),0); // legacy date is not an activity timestamp
 await page.getByRole('button',{name:'讀完了 ○',exact:true}).first().click();
 await page.getByText('連續閱讀 3 天',{exact:true}).waitFor();await page.getByText(/連續 3 天了/).waitFor();
 assert.equal(await page.locator('.reading-complete').count(),0);
 await page.getByRole('button',{name:'收藏 '+issue.articles[0].vocabulary[0].term,exact:true}).click();
 assert.match(await page.locator('.learning-heading').textContent(),/1 個收藏/);
 assert.match(await page.locator('.review-start').textContent(),/新收藏從明天/);
 await page.getByLabel('本機讀者',{exact:true}).selectOption('reader-2');
 await page.waitForFunction(()=>document.querySelector('progress')?.value===0);assert.match(await page.locator('.learning-heading').textContent(),/0 個收藏/);
 await page.getByLabel('本機讀者',{exact:true}).selectOption('reader-1');await page.waitForFunction(()=>document.querySelector('progress')?.value===2);
 while(await page.getByRole('button',{name:'讀完了 ○',exact:true}).count())await page.getByRole('button',{name:'讀完了 ○',exact:true}).first().click();
 await page.locator('.reading-complete').waitFor();const completed=await page.locator('.reading-complete time').getAttribute('datetime');assert.ok(completed);
 await page.reload();await page.waitForFunction(()=>document.querySelector('progress')?.value===4);assert.equal(await page.locator('.reading-complete time').getAttribute('datetime'),completed);
 await page.getByRole('button',{name:/國中版/}).click();await page.waitForURL('**edition=junior');await page.waitForFunction(()=>document.querySelector('progress')?.value===4);
 await page.locator('.reading-recommendations li').first().waitFor();assert.equal(await page.locator('.reading-recommendations li').count(),2);
 const recommendation=await page.locator('.reading-recommendations a').first().getAttribute('href');assert.match(recommendation,/\/stories\/.+\?edition=junior$/);
 checks.push('legacy keys, three-profile isolation, cross-level completion, actual reading dates, milestone, saved words and two targeted recommendations');console.log(checks.at(-1));
 await page.evaluate(({key,day})=>{const state=JSON.parse(localStorage.getItem(key));const first=state.cards[0];state.cards=Array.from({length:11},(_,i)=>({...first,id:'due-'+i,term:'review-word-'+i,nextReview:day}));state.reviews={};localStorage.setItem(key,JSON.stringify(state));},{key,day});
 await page.reload();await page.getByRole('button',{name:'開始今日複習（10 個）',exact:true}).click();
 await page.getByRole('button',{name:'查看詞義',exact:true}).click();await page.getByRole('button',{name:'還記得',exact:true}).click();
 let state=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);const firstId=state.reviews[day].done[0];assert.equal(state.cards.find(c=>c.id===firstId).nextReview,shiftDay(day,3));
 await page.reload();await page.getByRole('button',{name:'查看詞義',exact:true}).click();await page.getByRole('button',{name:'再看一次',exact:true}).click();
 state=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);assert.equal(state.cards.find(c=>c.id===state.reviews[day].done[1]).nextReview,shiftDay(day,1));
 for(let i=2;i<10;i++){await page.getByRole('button',{name:'查看詞義',exact:true}).click();await page.getByRole('button',{name:'還記得',exact:true}).click();}
 await page.locator('.review-finished').waitFor();await page.reload();await page.locator('.review-finished').waitFor();assert.equal(await page.locator('.review-card').count(),0);
 state=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);assert.equal(state.reviews[day].done.length,10);assert.equal(state.cards.filter(c=>c.nextReview===day).length,1);
 checks.push('real review controls, reveal before rating, 3/1-day scheduling, persisted queue and ten-card limit after refresh');
 for(const edition of ['elementary','junior','senior']){
  for(const width of [375,768,1440]){
   await page.setViewportSize({width,height:1000});await page.goto(origin+'/?edition='+edition);await page.locator('.reader-learning-section').first().waitFor();
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,edition+' '+width);
   await page.screenshot({path:`${target}/${edition}-${width}.png`,fullPage:true});
  }
  for(const mode of ['color','ink']){const r=await fetch(`${origin}/api/issues/${issue.issueDate}/pdf?edition=${edition}&mode=${mode}`);assert.equal(r.status,200);assert.equal((await PDFDocument.load(await r.arrayBuffer())).getPageCount(),2);}
 }
 checks.push('three editions at nine viewports, unchanged six two-page PDF downloads');
 assert.equal((await fetch(origin+'/api/reader/library?before=bad&edition=junior')).status,400);
 assert.deepEqual(await fetch(origin+`/api/reader/library?before=${issue.issueDate}&edition=junior`).then(r=>r.json()),{stories:[]});
 const blocked=await browser.newContext();const noStorage=await blocked.newPage();noStorage.on('pageerror',e=>errors.push(e.message));
 await noStorage.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('STORAGE_DISABLED');}}));
 await noStorage.goto(origin+'/?edition=elementary');await noStorage.getByRole('button',{name:'讀完了 ○',exact:true}).first().click();await noStorage.waitForFunction(()=>document.querySelector('progress')?.value===1);
 await noStorage.getByText(/瀏覽器未允許儲存/).waitFor();await blocked.close();
 await page.evaluate(key=>localStorage.setItem(key,'corrupt-json'),key);await page.reload();await page.locator('.reader-learning-section').first().waitFor();
 assert.match(await page.locator('.learning-heading').textContent(),/0 個收藏/);assert.deepEqual(errors,[]);assert.deepEqual(mutations,[]);
 checks.push('validated read-only API, disabled/corrupt storage recovery, no editorial mutations or browser errors');
 await writeFile(target+'/verification.json',JSON.stringify({status:'passed',checks,errors,mutations,modelsCalled:false,cloudWritten:false},null,2));console.log(JSON.stringify({status:'passed',checks}));
}finally{await context?.close();await browser.close();}
