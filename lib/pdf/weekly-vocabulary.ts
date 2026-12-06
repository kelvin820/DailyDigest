import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {chromium} from 'playwright-core';
import serverChromium from '@sparticuz/chromium';
import {PDFDocument} from 'pdf-lib';
import {withPdfProfile} from './temporary-profile';
import {withPdfBrowserSlot} from './browser-slot';
import {recoverClosedBrowser} from './browser-retry';
import {editions,type Edition} from '../../config/editions';
import type {WeeklyVocabulary} from '../reader/weekly-vocabulary';
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function weeklyVocabularyHtml(snapshot:WeeklyVocabulary,edition:Edition,rowsPerPage=12){
 const data=snapshot.editions[edition],batches=Array.from({length:Math.max(1,Math.ceil(data.words.length/rowsPerPage))},(_,i)=>data.words.slice(i*rowsPerPage,(i+1)*rowsPerPage));
 return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><style>
 @font-face{font-family:DDSerif;src:url(http://dayday-weekly.local/fonts/dd-serif-latin-v1.ttf)}@font-face{font-family:DDSans;src:url(http://dayday-weekly.local/fonts/dd-sans-latin-v1.ttf)}@font-face{font-family:DDTC;src:url(http://dayday-weekly.local/fonts/NotoSansTC-Print.ttf)}
 @page{size:A4;margin:0}*{box-sizing:border-box}body{margin:0;color:#20201e;background:white;font:11pt/1.4 DDSans,DDTC,sans-serif}.sheet{width:210mm;height:297mm;padding:11mm 12mm 8mm;display:flex;flex-direction:column;break-after:page}.sheet:last-child{break-after:auto}header{border-top:1.5pt solid;padding-top:3mm}header>p{font-size:8pt;letter-spacing:1px;margin:0}h1{font:32pt DDSerif,serif;margin:3mm 0}h2{font:16pt DDSerif,DDTC,serif;margin:0 0 3mm}.meta{display:flex;justify-content:space-between;border-block:.6pt solid;padding:2mm 0;font-size:9pt}.note{font-size:9pt;margin:3mm 0}table{border-collapse:collapse;width:100%;table-layout:fixed}th{text-align:left;font-size:9pt;padding:2mm 1.5mm;border-bottom:1pt solid}td{vertical-align:top;padding:3mm 1.5mm;border-bottom:.4pt solid #999;overflow-wrap:anywhere}td:first-child{font-weight:600}td:last-child{font-size:8pt}footer{margin-top:auto;border-top:.6pt solid;padding-top:3mm;display:flex;align-items:end;justify-content:space-between;font-size:8pt}footer img{width:33mm;height:auto}.empty{padding:12mm 0}
 </style><body>${batches.map((rows,index)=>`<section class="sheet"><header><p>THE WORLD, A LITTLE EVERY DAY.</p><h1>DAILY DIGEST</h1><h2>Weekly Vocabulary · 每週生詞表</h2><div class="meta"><span>${snapshot.weekStart} - ${snapshot.weekEnd}</span><span>${escape(editions[edition].label)} / ${editions[edition].cefr}</span></div></header><p class="note">本週已刊 ${data.dates.length} 期 · 共 ${data.words.length} 詞 · 按出處保留相同詞，不含試閱稿</p><table><colgroup><col style="width:22%"><col style="width:34%"><col style="width:28%"><col style="width:16%"></colgroup><thead><tr><th>Word</th><th>English meaning</th><th>中文釋義</th><th>出處日期</th></tr></thead><tbody>${rows.map(w=>`<tr><td>${escape(w.term)}</td><td>${escape(w.definitionEn)}</td><td>${escape(w.definitionZh)}</td><td>${w.date}</td></tr>`).join('')}</tbody></table>${rows.length?'':'<p class="empty">這一週尚無已刊生詞。</p>'}<footer><img src="http://dayday-weekly.local/branding/dayday-wordmark-dark.png" alt="DayDay Inc."><span>${snapshot.weekEnd} · ${index+1} / ${batches.length}</span></footer></section>`).join('')}</body></html>`;
}
export async function renderWeeklyVocabulary(snapshot:WeeklyVocabulary,edition:Edition){
 return withPdfBrowserSlot(()=>recoverClosedBrowser(()=>withPdfProfile(async profile=>{
  if(process.env.VERCEL)serverChromium.setGraphicsMode=false;
  const context=await chromium.launchPersistentContext(profile,process.env.VERCEL?{args:serverChromium.args,executablePath:await serverChromium.executablePath(),headless:true}:{executablePath:process.env.DD_CHROME||undefined,headless:true});
  try{
   await context.route('**/*',async route=>{const url=new URL(route.request().url());if(url.origin!=='http://dayday-weekly.local'||!/^\/(?:fonts\/(?:dd-serif-latin-v1|dd-sans-latin-v1|NotoSansTC-Print)\.ttf|branding\/dayday-wordmark-dark\.png)$/.test(url.pathname))return route.abort();return route.fulfill({body:await readFile(resolve('public','.'+url.pathname)),contentType:url.pathname.endsWith('.ttf')?'font/ttf':'image/png'});});
   const page=context.pages()[0];let rowsPerPage=0;
   // Preserve readable type: long definitions get fewer rows, never clipped text.
   for(const size of [12,10,8,6,4,2,1]){
    await page.setContent(weeklyVocabularyHtml(snapshot,edition,size),{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);
    const overflow=await page.locator('.sheet').evaluateAll(nodes=>nodes.some(node=>node.scrollHeight>node.clientHeight+2));if(!overflow){rowsPerPage=size;break;}
   }
   if(!rowsPerPage)throw Error('WEEKLY_PDF_OVERFLOW');
   const bytes=await page.pdf({format:'A4',printBackground:true,preferCSSPageSize:true,margin:{top:0,bottom:0,left:0,right:0}}),pages=(await PDFDocument.load(bytes)).getPageCount();
   if(pages!==Math.max(1,Math.ceil(snapshot.editions[edition].words.length/rowsPerPage)))throw Error('WEEKLY_PDF_PAGE_COUNT');return {bytes,pages};
  }finally{await context.close().catch(()=>{});}
 })));
}
