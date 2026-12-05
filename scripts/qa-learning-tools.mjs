// Isolated local browser regression: fixture quizzes + mocked native speech API.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {fixtureQuestions} from '../tests/helpers/quizzes.mjs';
import {makeQuiz,quizHash} from '../lib/learning/quiz-server.ts';
const origin=process.env.DD_QA_ORIGIN||'http://127.0.0.1:4328',out='output/learning-tools-qa';
assert.equal(new URL(origin).hostname,'127.0.0.1');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.DD_CHROME||'C:/Program Files/Google/Chrome/Application/chrome.exe'}),errors=[],mutations=[],checks=[];
try{
 const context=await browser.newContext({timezoneId:'Asia/Taipei'});
 await context.addInitScript(()=>{
  window.__speech={calls:[],cancelled:0,last:null};
  window.SpeechSynthesisUtterance=class{constructor(text){this.text=text;this.rate=1;this.lang='';}};
  Object.defineProperty(window,'speechSynthesis',{configurable:true,value:{getVoices:()=>[{lang:'en-US',name:'Test English'}],speak:u=>{window.__speech.calls.push({text:u.text,lang:u.lang,rate:u.rate});window.__speech.last=u;},cancel:()=>{window.__speech.cancelled++;}}});
 });
 const issues={},quizzes={};for(const edition of ['elementary','junior','senior']){
  const data=await fetch(origin+'/api/issues/latest?edition='+edition).then(r=>r.json());issues[edition]=data.issue;
  quizzes[edition]=Object.fromEntries(data.issue.articles.map(a=>{const q=makeQuiz(fixtureQuestions(a),a);return [a.storyId,{version:q.version,sourceHash:q.sourceHash,questions:q.questions,quizHash:quizHash(q)}];}));
 }
 const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(new URL(r.url()).pathname.startsWith('/api/')&&r.method()!=='GET')mutations.push(r.url());});
 await page.route('**/api/issues/*/quizzes?*',route=>{const e=new URL(route.request().url()).searchParams.get('edition');return route.fulfill({json:{quizzes:quizzes[e]}});});
 await page.goto(origin+'/?edition=elementary');await page.locator('.reading-quiz').first().waitFor();assert.equal(await page.locator('.reading-quiz').count(),4);
 let first=page.locator('.reading-quiz').first();await first.locator('summary').first().click();
 const q=quizzes.elementary[issues.elementary.articles[0].storyId];
 for(let i=0;i<3;i++)await first.locator('.quiz-question').nth(i).locator('.quiz-options button').nth(i===0?3:q.questions[i].answer).click();
 await first.getByText('本篇測驗 2／3 · 已保存本機成績',{exact:true}).waitFor();assert.equal(await first.locator('.quiz-feedback').count(),3);
 await page.reload();first=page.locator('.reading-quiz').first();await first.locator('summary').first().click();await first.getByText('本篇測驗 2／3 · 已保存本機成績',{exact:true}).waitFor();
 assert.match(await page.locator('.weekly-quiz-score').textContent(),/2.0／3/);
 await page.getByLabel('本機讀者',{exact:true}).selectOption('reader-2');assert.equal(await first.locator('.quiz-feedback').count(),0);
 await page.getByLabel('本機讀者',{exact:true}).selectOption('reader-1');await first.getByText(/本篇測驗 2／3/).waitFor();
 await page.getByRole('button',{name:/國中版/}).click();await page.waitForURL('**edition=junior');await page.locator('.reading-quiz').first().waitFor();assert.equal(await page.locator('.quiz-feedback').count(),0);
 checks.push('twelve questions per edition, feedback/explanations, persisted 2/3 score, weekly average and profile/level isolation');
 const firstArticle=page.locator('.article').first();await firstArticle.locator('.article-speech select').selectOption('0.8');await firstArticle.getByRole('button',{name:'朗讀這篇',exact:true}).click();
 assert.deepEqual(await page.evaluate(()=>window.__speech.calls.at(-1)),{text:issues.junior.articles[0].bodyParagraphs.join(' '),lang:'en-US',rate:0.8});
 await page.locator('.article').nth(1).getByRole('button',{name:'朗讀這篇',exact:true}).click();assert.equal(await page.evaluate(()=>window.__speech.cancelled),1);
 await page.getByRole('button',{name:/高中版/}).click();await page.waitForURL('**edition=senior');assert.ok((await page.evaluate(()=>window.__speech.cancelled))>=2);assert.equal(await page.getByRole('button',{name:'停止朗讀',exact:true}).count(),0);
 await page.locator('.article').first().getByRole('button',{name:'朗讀這篇',exact:true}).click();await page.evaluate(()=>window.__speech.last.onend?.());assert.equal(await page.getByRole('button',{name:'停止朗讀',exact:true}).count(),0);
 checks.push('native speech interface uses current English body, en-US and 0.8x; cancels on next article/edition and resets after end');
 for(const edition of ['elementary','junior','senior'])for(const width of [375,1440]){
  await page.setViewportSize({width,height:1000});await page.goto(origin+'/?edition='+edition);await page.locator('.reading-quiz').first().waitFor();await page.locator('.reading-quiz>summary').first().click();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:`${out}/${edition}-${width}.png`,fullPage:true});
 }
 const changed=quizzes.elementary[issues.elementary.articles[0].storyId];changed.quizHash='f'.repeat(64);await page.goto(origin+'/?edition=elementary');await page.locator('.reading-quiz').first().waitFor();assert.equal(await page.locator('.quiz-feedback').count(),0);
 const unsupported=await browser.newContext();await unsupported.addInitScript(()=>Object.defineProperty(window,'speechSynthesis',{value:undefined}));const noSpeech=await unsupported.newPage();noSpeech.on('pageerror',e=>errors.push(e.message));await noSpeech.goto(origin+'/?edition=elementary');await noSpeech.locator('.article').first().waitFor();assert.equal(await noSpeech.locator('.article-speech').count(),0);await unsupported.close();
 assert.deepEqual(errors,[]);assert.deepEqual(mutations,[]);checks.push('six responsive layouts, changed quiz version resets answers, unsupported speech hides controls, no model/editorial mutations');
 await writeFile(out+'/verification.json',JSON.stringify({status:'passed',checks,errors,mutations,realModelCalls:false,speechMocked:true,safariDeviceTested:false},null,2));console.log(JSON.stringify({status:'passed',checks}));await context.close();
}finally{await browser.close();}
