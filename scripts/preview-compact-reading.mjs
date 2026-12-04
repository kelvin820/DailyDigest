// Build a standalone local comparison from existing published copies. No model
// calls, remote fetches, database writes, or production publication.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {stats,containsTerm} from '../lib/content/core.mjs';
import {esc,safeUrl} from '../lib/render-shared.mjs';
import {editionKeys,editions} from '../config/editions.ts';
import {compactWordTargets} from '../config/reading-profiles.ts';

const sample=JSON.parse(await readFile('content/reading-preview/compact-80-sample.json','utf8'));
const output=resolve('output/reading-preview/compact-80');await mkdir(output,{recursive:true});
const reports=[],sections=[];
for(const edition of editionKeys){
 const issue=JSON.parse(await readFile(`output/pdf/recovered-${sample.sourceIssue}/${edition}.json`,'utf8'));
 const original=issue.articles.find(a=>a.storyId===sample.storyId);assert.ok(original);
 const short=sample.editions[edition],before=stats(original.bodyParagraphs.join(' ')),after=stats(short.bodyParagraphs.join(' '));
 const target=compactWordTargets[edition],config=editions[edition];
 assert.ok(after.count>=target.min&&after.count<=target.max);
 assert.ok(after.average<=config.avg&&after.max<=config.sentenceMax);
 assert.ok(short.vocabulary.every(v=>containsTerm(short.bodyParagraphs.join(' '),v.term)));
 const image=await readFile(`output/pdf/recovered-${sample.sourceIssue}/assets/${edition}-${original.order}.jpg`);
 const source=original.sources[0],remainingPercent=Math.round(after.count/before.count*100);
 reports.push({edition,originalWords:before.count,shortWords:after.count,remainingPercent,target,statistics:after});
 const paragraphs=ps=>ps.map(p=>`<p>${esc(p)}</p>`).join('');
 sections.push(`<section class="edition" style="--paper:${config.paper}"><div class="edition-heading"><h2>${esc(config.label)} / ${esc(issue.targetCefr)}</h2><span>新目標 ${target.min}–${target.max} 詞</span></div>
 <h3>${esc(original.headline)}</h3><div class="comparison"><article aria-label="${esc(config.label)}原版"><h4>原版 <span>${before.count} 詞</span></h4>${paragraphs(original.bodyParagraphs)}</article>
 <article aria-label="${esc(config.label)}短版"><h4>短版 <span>${after.count} 詞 · 原文的 ${remainingPercent}%</span></h4>${paragraphs(short.bodyParagraphs)}<dl>${short.vocabulary.map(v=>`<div><dt>${esc(v.term)} <small>${esc(v.meaningZhHant)}</small></dt><dd>${esc(v.definitionEn)}</dd></div>`).join('')}</dl></article>
 <figure><img src="data:image/jpeg;base64,${image.toString('base64')}" alt="${esc(original.image.alt)}"><figcaption>沿用既有 AI 插畫，完整比例呈現。</figcaption></figure></div>
 <p class="source">原刊 ${sample.sourceIssue} · <a href="${safeUrl(source.url)}">${esc(source.publisher)}</a>${source.licenseUrl?` · <a href="${safeUrl(source.licenseUrl)}">CC BY 3.0</a>`:''}</p></section>`);
}
const html=`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Daily Digest · 八成字數試讀</title><style>
*{box-sizing:border-box}body{margin:0;background:#faf7ef;color:#242620;font-family:Arial,"Microsoft JhengHei",sans-serif}main{max-width:1320px;margin:auto;padding:28px}header{border-top:3px solid;border-bottom:1px solid;padding:16px 0 22px}header p{font-size:12px;letter-spacing:1.8px;margin:0}h1{text-align:center;font:700 clamp(36px,5vw,72px)/1.1 Georgia,"Times New Roman",serif;margin:16px 0}header .note{letter-spacing:0;line-height:1.8;font-size:14px;text-align:center}.edition{margin:30px 0;padding:24px;background:var(--paper);border-top:1px solid}.edition-heading{display:flex;gap:16px;align-items:center;justify-content:space-between}.edition-heading h2{font-size:17px;margin:0}.edition-heading span{font-size:13px}h3{font:400 28px/1.2 Georgia,serif;margin:20px 0}.comparison{display:grid;grid-template-columns:1fr 1fr .85fr;gap:26px;align-items:start}h4{margin:0 0 12px;font-size:15px}h4 span{font-weight:400;font-size:12px;display:block;margin-top:5px}article p{font-size:18px;line-height:1.65;margin:0}dl{border-top:1px solid #aaa;margin:18px 0 0;padding-top:12px;display:grid;gap:10px}dt{font-weight:bold;font-size:15px}dt small{font-weight:normal}dd{margin:3px 0 0;font-size:13px;line-height:1.5}figure{margin:0}img{display:block;width:100%;height:auto;object-fit:contain}figcaption,.source{font-size:11px;line-height:1.6}.source{margin:18px 0 0;color:#4a4b43}a{color:inherit}footer{border-top:1px solid;padding:16px 0 4px;font-size:12px;line-height:1.8}@media(max-width:760px){main{padding:16px}.edition{padding:18px}.comparison{grid-template-columns:1fr;gap:20px}figure{max-width:420px}h3{font-size:25px}article p{font-size:18px}.edition-heading{align-items:start;flex-direction:column;gap:6px}}@media print{main{padding:0}.edition{break-inside:avoid}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style><main><header><p>THE WORLD, A LITTLE EVERY DAY. · READING PROOF</p><h1>DAILY DIGEST</h1><p class="note">八成字數試讀 · 以既有歷史稿比較閱讀負擔，非今日新刊。<br>四篇與兩個生詞保留；縮減次要細節，不提高句子難度。</p></header>${sections.join('')}<footer>本頁為人工編修的歷史試讀稿，尚未發布；不是新選題管線或供應商生成的驗收結果。<br>未修改舊刊、未呼叫模型、未重新生圖。自動出刊設定維持原狀。</footer></main></html>`;
await writeFile(resolve(output,'index.html'),html);
await writeFile(resolve(output,'verification.json'),JSON.stringify({profile:sample.profile,method:sample.method,modelCalls:0,cloudWrites:0,reports},null,2));
if(process.argv.includes('--verify')){
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true,executablePath:process.env.DD_CHROME||undefined});
 try{
  const page=await browser.newPage({viewport:{width:1360,height:1000}});
  await page.setContent(html,{waitUntil:'load'});
  assert.equal(await page.locator('img').count(),3);
  assert.ok(await page.locator('img').evaluateAll(imgs=>imgs.every(img=>img.complete&&img.naturalWidth>0)));
  await page.screenshot({path:resolve(output,'desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth));
  await page.screenshot({path:resolve(output,'mobile.png'),fullPage:true});
 }finally{await browser.close();}
}
console.log(JSON.stringify({output,reports},null,2));
