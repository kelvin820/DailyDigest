// Verify the production PDF renderer locally using existing stories and images.
// No model calls, cloud writes, publication changes or historic PDF replacement.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,copyFile,rm} from 'node:fs/promises';
import {resolve,join,sep} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
import {editionSettings} from '../config/edition-settings.mjs';
import {renderPrint,printStyles} from '../lib/render.mjs';
import {renderWebPdfs} from '../lib/pdf/vercel.ts';
import {checkPrintLayout} from '../lib/pdf/print-checks.mjs';
import {PDF_TEMPLATE_VERSION} from '../lib/pdf/alternating-layout.mjs';
import {localServer} from '../lib/pdf/local-server.mjs';

const date=process.argv[2]??'2026-11-27';
assert.match(date,/^\d{4}-\d{2}-\d{2}$/);
const output=resolve('output/pdf/approved-template-check'),cache=resolve(date==='2026-11-27'?'output/pdf/alternating-sample':'output/pdf/recovered-'+date);
const root=resolve('public/preview-issues/2000-01-01'),temporary=join(root,'r'+Date.now());
assert.ok(temporary.startsWith(root+sep));
await mkdir(join(cache,'assets'),{recursive:true});
const prefix='/preview-issues/2000-01-01/'+temporary.split(/[\\/]/).at(-1);
await mkdir(join(temporary,'assets'),{recursive:true});await mkdir(join(output,'fonts'),{recursive:true});await mkdir(join(output,'assets'),{recursive:true});await mkdir(join(output,'branding'),{recursive:true});
for(const font of ['NotoSans-Regular.ttf','NotoSansTC.ttf','Newsreader.ttf','PlayfairDisplay.ttf','OldStandard-Bold.ttf','LibreCaslonText.ttf'])await copyFile(resolve('public/fonts',font),join(output,'fonts',font));
// Match the server's corrected CJK cmap without changing the Latin body metrics.
await copyFile('public/fonts/NotoSansTC-Print.ttf',join(output,'fonts/NotoSansTC.ttf'));
await copyFile('public/branding/dayday-wordmark-dark.png',join(output,'branding/dayday-wordmark-dark.png'));
const proofs=[],files=[],job={id:randomUUID(),editions:[],pdfs:[]};
let browser,server;
try{
 for(const edition of Object.keys(editionSettings)){
  let issue;try{issue=JSON.parse(await readFile(join(cache,edition+'.json'),'utf8'));}catch{const r=await fetch(`https://daily-digest-wine-two.vercel.app/api/issues/${date}?edition=${edition}`);assert.ok(r.ok);issue=(await r.json()).issue;}
  assert.equal(issue.issueDate,date);assert.equal(issue.articles.length,4);
  issue={...issue,publishedAt:null,reviewCopy:true,templateVersion:PDF_TEMPLATE_VERSION};
  for(const a of issue.articles){
   assert.equal(a.image.kind,'generated_illustration');const name=`${edition}-${a.order}.jpg`;
   let bytes;try{bytes=await readFile(join(cache,'assets',name));}catch{const r=await fetch(new URL(a.image.rendition.printPath,'https://daily-digest-wine-two.vercel.app'));assert.ok(r.ok);bytes=Buffer.from(await r.arrayBuffer());await writeFile(join(cache,'assets',name),bytes);}
   const asset=createHash('sha256').update(bytes).digest('hex')+'-print.jpg';
   await writeFile(join(temporary,'assets',asset),bytes);await writeFile(join(output,'assets',asset),bytes);
   a.image.rendition.printPath=prefix+'/assets/'+asset;
  }
  job.editions.push(issue);await writeFile(join(output,edition+'.json'),JSON.stringify(issue,null,2));
 }
 // Exercise the same isolated browser, asset routing and checkpoints as Vercel.
 if(!process.argv.includes('--check-output'))for(const issue of job.editions){
  const result=await renderWebPdfs(job,issue.edition,async(path,bytes)=>{
   const mode=path.endsWith('-ink.pdf')?'ink':'color';
   await writeFile(join(output,`${issue.edition}-${mode}.pdf`),bytes);
  });
  assert.equal(result.length,2);for(const receipt of result){assert.equal(receipt.pages,2);const bytes=await readFile(join(output,`${receipt.edition}-${receipt.mode}.pdf`));assert.equal(createHash('sha256').update(bytes).digest('hex'),receipt.sha256);}
 }
 server=await localServer(output);browser=await chromium.launch({headless:true,executablePath:process.env.DD_CHROME||undefined});
 const page=await browser.newPage();
 await page.route('**/*',async r=>{
  const url=new URL(r.request().url());if(url.origin!==server.origin)return r.abort();
  const path=resolve(output,'.'+decodeURIComponent(url.pathname));if(!path.startsWith(output+sep))return r.abort();
  const type=path.endsWith('.ttf')?'font/ttf':path.endsWith('.png')?'image/png':path.endsWith('.jpg')?'image/jpeg':'text/html';
  try{return r.fulfill({body:await readFile(path),contentType:type});}catch{return r.abort();}
 });
 for(const issue of job.editions)for(const mode of ['color','ink']){
  const name=`${issue.edition}-${mode}`,html=renderPrint(issue,mode).replaceAll(prefix+'/','').replaceAll('/branding/','branding/');
  await writeFile(join(output,name+'.html'),`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><style>${printStyles(issue,mode).replaceAll('/fonts/','fonts/')}</style><body>${html}</body></html>`);
  await page.goto(server.origin+'/'+name+'.html');const layout=await checkPrintLayout(page,editionSettings[issue.edition].minPrintSize,4);
  assert.equal(await page.locator('.story-image').count(),4);
  proofs.push({edition:issue.edition,mode,layout});
  files.push({edition:issue.edition,mode,pages:2,pagination:'fixed',revision:issue.revision,issueDate:date,templateVersion:issue.templateVersion,path:join(output,name+'.pdf'),payloadPath:join(output,issue.edition+'.json'),layout});
 }
 // Fault checks must reject cropped artwork, missing headers, misplaced words and overflow.
 const url=server.origin+'/senior-color.html',failures=[];
 for(const [name,selector,mutation,error] of [
  ['cropped image','.story-image',e=>{e.style.objectFit='cover';e.style.height='10mm';},/PDF_ARTICLE_FLOW/],
  ['missing repeated header','.proof-head h1',e=>e.remove(),/PDF_PAGE_FURNITURE/],
  ['overflowing article','.body-copy',e=>{e.innerHTML='<p>'+('Long text '.repeat(700))+'</p>';},/PDF_OVERFLOW/],
  ['undersized body','.body-copy',e=>{e.style.fontSize='8pt';},/PDF_BODY_TOO_SMALL/],
  ['misplaced vocabulary','.vocabulary',e=>e.closest('article').querySelector('.copy').append(e),/PDF_ARTICLE_FLOW/],
 ]){
  await page.goto(url);await page.locator(selector).first().evaluate(mutation);await assert.rejects(checkPrintLayout(page,11,4),error);failures.push(name);
 }
 await writeFile(join(output,'render-manifest.json'),JSON.stringify(files,null,2));
 execFileSync(process.env.DD_PYTHON||'python',['scripts/verify-pdfs.py','--manifest',join(output,'render-manifest.json')],{stdio:'inherit'});
 await writeFile(join(output,'verification.json'),JSON.stringify({productionRenderer:true,renderedThisRun:!process.argv.includes('--check-output'),cloudWrites:0,modelCalls:0,proofs,failures},null,2));
 console.log('PASS: production renderer, six two-page PDFs, all text/fonts, full images, repeated mastheads, edge logos, five fault checks.');
}finally{
 if(browser)await browser.close();if(server)await server.close();
 await rm(temporary,{recursive:true,force:true});
}
