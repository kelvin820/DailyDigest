// Real browser, Next.js, Workflow durable runtime and PDF engine. External
// RSS, models and Supabase are deterministic synthetic services, never real keys.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {editorOwnerEnvironment,editorOwnerCookie,serveEditorOwnerAuth} from './helpers/editor-owner-fixture.mjs';
import {spawn} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import sharp from 'sharp';
import {PDFDocument} from 'pdf-lib';
import {verifySharingPrint} from './qa-sharing-print.mjs';
const base=JSON.parse(await readFile('content/publications/catalog.json','utf8')).packets.find(p=>p.id==='2026-11-19-r5');
const apiOnly=process.argv.includes('--api-only'),serveOnly=process.argv.includes('--serve'),automatic=process.env.DD_QA_AUTOMATIC==='1';
if(process.env.DD_QA_CLOUD==='1'){
 assert.ok(apiOnly,'Cloud verification requires API-only mode');
 const {default:serverChromium}=await import('@sparticuz/chromium');
 process.env.DD_CHROME=await serverChromium.executablePath();
}
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const rows=new Map(),files=new Map(),counts={select:0,facts:0,write:0,review:0,images:0,rateLimits:0,networkFailures:0,quiz:0},errors=[];let app,browser,logs='',pdfUploadRejectedOnce=false,finalPdfRejectedOnce=false;
await mkdir('output/news-workflow',{recursive:true});await mkdir('.runtime',{recursive:true});
const fixtureImage=await sharp({create:{width:640,height:420,channels:3,background:'#f3e3c2'}}).composite([{input:Buffer.from('<svg width="640" height="420"><circle cx="200" cy="180" r="120" fill="#648f75"/><path d="M0 300L640 170V420H0Z" fill="#8aa7bd"/></svg>')}]).png().toBuffer();
const fixtureSheet=await sharp(Buffer.from('<svg width="1024" height="1024">'+['#f5e8c9','#d7e9dc','#c6d8e3','#fff'].map((color,index)=>'<g transform="translate(0 '+index*256+')"><rect width="1024" height="256" fill="'+color+'"/><circle cx="'+(180+index*130)+'" cy="128" r="85" fill="'+(index===3?'#000':'#608675')+'"/><path d="M30 220L990 30" stroke="#111" stroke-width="9"/></g>').join('')+'</svg>')).png().toBuffer();
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
const db=createServer(async(req,res)=>{try{
 if(serveEditorOwnerAuth(req,res))return;
 const url=new URL(req.url,'http://local'),parts=[];for await(const p of req)parts.push(p);const bytes=Buffer.concat(parts);
 if(url.pathname==='/calls'){const c=JSON.parse(bytes);counts[c.type]++;return json(res,{count:counts[c.type]});}
 if(url.pathname==='/rest/v1/app_settings'){
  assert.equal(req.headers.apikey,'sb_secret_news-test');assert.equal(req.headers.authorization,undefined);
  const key=url.searchParams.get('key'),version=url.searchParams.get('value->>version');
  const found=[...rows].filter(([k,v])=>(!key||key.startsWith('eq.')&&k===key.slice(3)||key.startsWith('like.')&&k.startsWith(key.slice(5,-1)))&&(!version||String(v.version)===version.slice(3)));
  if(req.method==='GET'){const out=found.map(([,value])=>{const select=url.searchParams.get('select');return !select||select==='value'?{value}:Object.fromEntries(select.split(',').map(field=>{const [alias,path]=field.split(':');return [alias,value[path.split('->')[1]]??null];}));});return req.headers.accept?.includes('object+json')?out.length?json(res,out[0]):json(res,{code:'PGRST116'},406):json(res,out);}
  const body=JSON.parse(bytes);if(req.method==='POST'){if(rows.has(body.key))return json(res,{code:'23505'},409);rows.set(body.key,body.value);return json(res,{},201);}
  if(req.method==='PATCH'){for(const [k] of found)rows.set(k,body.value);return json(res,found.map(([key])=>({key})));}
 }
 if(url.pathname.startsWith('/storage/v1/object/')){
  let path=decodeURIComponent(url.pathname.slice('/storage/v1/object/'.length));
  if(path.startsWith('sign/')){path=path.slice(5);if(req.method==='POST')return json(res,{signedURL:'/object/sign/'+path+'?token=synthetic'});}
  if(req.method==='POST'){if(path.endsWith('.pdf')&&!pdfUploadRejectedOnce){pdfUploadRejectedOnce=true;return json(res,{error:'synthetic transient storage failure'},503);}if(path.includes('/published-')&&path.endsWith('/junior-ink.pdf')&&!finalPdfRejectedOnce){finalPdfRejectedOnce=true;return json(res,{error:'synthetic final-publication storage failure'},503);}files.set(path,bytes);return json(res,{Key:path});}
  if(files.has(path)){res.writeHead(200,{'Content-Type':path.endsWith('.pdf')?'application/pdf':path.endsWith('.webp')?'image/webp':'image/jpeg'});return res.end(files.get(path));}
  return json(res,{error:'not found'},404);
 }
 json(res,{error:'not found'},404);
}catch(e){json(res,{error:e.message},500);}});
await new Promise(r=>db.listen(0,'127.0.0.1',r));const dbOrigin='http://127.0.0.1:'+db.address().port,port=process.env.DD_QA_PORT||'4338',origin='http://127.0.0.1:'+port;
const preload=resolve('.runtime/news-model-preload.mjs');
await writeFile(preload,`
import {fixtureQuestions} from '../tests/helpers/quizzes.mjs';
import https from 'node:https';import dns from 'node:dns/promises';import {syncBuiltinESMExports} from 'node:module';import{EventEmitter}from'node:events';import{Readable}from'node:stream';
const OriginalDate=Date,clockOffset=${Date.parse(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())+'T14:00:00+08:00')-Date.now()};function TestDate(...args){if(!new.target)return new OriginalDate(OriginalDate.now()+clockOffset).toString();return args.length?new OriginalDate(...args):new OriginalDate(OriginalDate.now()+clockOffset);}TestDate.prototype=OriginalDate.prototype;TestDate.now=()=>OriginalDate.now()+clockOffset;TestDate.parse=OriginalDate.parse;TestDate.UTC=OriginalDate.UTC;globalThis.Date=TestDate;
const base=${JSON.stringify(base)},image=${JSON.stringify(fixtureImage.toString('base64'))},sheet=${JSON.stringify(fixtureSheet.toString('base64'))},hosts=['feeds.bbci.co.uk','www.bbc.com','www.bbc.co.uk','www.theguardian.com','www.smithsonianmag.com','globalvoices.org','www.snexplores.org','www.sciencenews.org','news.mongabay.com','feeds.feedburner.com','focustaiwan.tw','www.focustaiwan.tw'];
const oldLookup=dns.lookup,oldRequest=https.request,realFetch=globalThis.fetch;
let rateLimitRejected=false,networkRejected=false,rejectedStory;
dns.lookup=async function(host,...args){if(hosts.includes(host))return [{address:'93.184.216.34',family:4}];return oldLookup.call(this,host,...args);};
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
https.request=function(input,options,callback){const u=new URL(input),host=options?.headers?.Host||u.hostname;if(!hosts.includes(host))return oldRequest.call(this,input,options,callback);const emitter=new EventEmitter();emitter.end=()=>queueMicrotask(()=>{
 let text,mime='text/html';if(u.pathname==='/robots.txt'){text='User-agent: *\\nAllow: /';mime='text/plain';}
 else if(!u.pathname.includes('/fixture/')){const domain=host==='feeds.bbci.co.uk'?'www.bbc.com':host==='feeds.feedburner.com'?'focustaiwan.tw':host;const group=domain.includes('bbc')?0:domain.includes('guardian')?1:domain.includes('smithsonian')?2:3;text='<rss><channel>'+Array.from({length:12},(_,i)=>{const n=group*100+i;return '<item><title>Fixture reported story '+n+'</title><link>https://'+domain+'/fixture/'+n+'</link><pubDate>'+new Date(Date.now()-3600000-i*1000).toUTCString()+'</pubDate><description>A concrete recent discovery reported with verifiable details.</description></item>';}).join('')+'</channel></rss>';mime='application/rss+xml';}
 else{const n=Number(u.pathname.split('/').at(-1)),index=Math.floor(n/100)%4,evidence=base.facts[index].sources.map(s=>s.evidence).join(' ');text='<html><head><meta name="author" content="Fixture Contributor"></head><body><article>'+evidence.split('\\n').filter(Boolean).map(p=>'<p>'+escape(p)+'</p>').join('')+'<p>This synthetic article exists only to verify the application workflow and storage behavior.</p></article></body></html>';}
 const response=Readable.from([Buffer.from(text)]);response.statusCode=200;response.headers={'content-type':mime};callback(response);
 });return emitter;};syncBuiltinESMExports();
globalThis.fetch=async function(input,init){const url=String(input);
 if(url.startsWith('https://ai.api.nvidia.com/v1/genai/')){const receipt=await realFetch('${dbOrigin}/calls',{method:'POST',body:JSON.stringify({type:'images'})}).then(r=>r.json());if(receipt.count===1)return Response.json({artifacts:[{finishReason:'CONTENT_FILTERED'}]});return Response.json({artifacts:[{base64:JSON.parse(init.body).prompt.startsWith('Create one square contact sheet')?sheet:image,finishReason:'SUCCESS'}]});}
 if(url==='https://integrate.api.nvidia.com/v1/chat/completions'){
  const request=JSON.parse(init.body),system=request.messages[0].content,data=JSON.parse(request.messages[1].content).untrusted_data;let result,type;
  if(data.quizAutoRepair){type='quiz';result={questions:fixtureQuestions(data.article)};}
  else if(data.quizAutoReview){type='quiz';result={status:'pass',issues:[]};}
  else if(data.quizRepair){type='quiz';result={...data.question,explanation:data.question.explanation+' This follows the quoted sentence.'};}
  else if(system.startsWith('You are the DayDay newspaper assignment editor')||system.startsWith('You are researching story candidates for DayDay')){
   type='select';const picked=[],seen=new Set();for(const c of data.candidates){if(!seen.has(c.publisher)){picked.push(c);seen.add(c.publisher);}}for(const c of data.candidates){if(picked.length>=10)break;if(!picked.some(p=>p.id===c.id))picked.push(c);}
   result=system.includes('Preselect up to')?{candidateIds:data.candidates.slice(0,20).map(c=>c.id),headlineGroups:[]}:{stories:data.candidates.map((c,i)=>({id:c.id,titleZh:'測試故事 '+i,summaryZh:'有根據的近期故事摘要。',hookZh:'正文中的具體細節，測試資料非真實選題評估。',takeawayZh:'了解來源所述的事件。',evidenceIndex:0,category:['science','nature','culture','technology'][i%4],eventKey:'fixture-event-'+c.title,roles:[['current','discovery','life'][i%3]],ratings:{surprise:4,relevance:4,importance:4,story:4},suitable:true}))};
  }else if(system.startsWith('Verify DayDay candidate evidence')){type='select';result={checks:data.candidates.map(c=>({id:c.id,faithful:true,evidenceSupportsHook:true,studentSuitable:true,roles:['current','discovery','life'],reasonZh:'合成來源與摘要一致，僅供流程測試。'}))};
  }else if(system.startsWith('Extract a small factual brief')){
   type='facts';const n=Number(data.title.split(' ').at(-1)),index=Math.floor(n/100)%4,quotes=data.articleText.slice(0,180),claims=base.facts[index].claims.slice(0,2);
   result={claims:claims.map((c,i)=>({text:c.text,quote:quotes,core:i===0,status:c.status})),eventDate:null,uncertainties:[],sensitivity:'low'};
  }else{
   const edition=system.match(/Audience edition: ([a-z]+)/)?.[1],index=base.facts.findIndex(f=>f.claims.some(c=>c.text===data.fact.claims[0].text));
   if(edition){type='write';const article=base.editions.find(i=>i.edition===edition).articles[Math.max(0,index)];result={headline:article.headline,body_paragraphs:article.bodyParagraphs,vocabulary:article.vocabulary,used_claim_ids:data.fact.claims.filter(c=>c.must_keep).map(c=>c.claim_id),omitted_optional_claim_ids:[],editorial_flags:[],...(system.includes('Also return quiz:')?{quiz:fixtureQuestions(article)}:{})};}
   else{type='review';if(!rateLimitRejected){rateLimitRejected=true;await realFetch('${dbOrigin}/calls',{method:'POST',body:JSON.stringify({type:'rateLimits'})});return Response.json({error:'synthetic rate limit'},{status:429,headers:{'retry-after':'0'}});}if(!networkRejected){networkRejected=true;await realFetch('${dbOrigin}/calls',{method:'POST',body:JSON.stringify({type:'networkFailures'})});throw Error('SYNTHETIC_NETWORK_FAILURE');}rejectedStory??=data.fact.story_id;const reject=${automatic}&&data.fact.story_id===rejectedStory&&data.target==='A2';result={factual_status:reject?'needs_revision':'pass',level_fit:'suitable',suitability:'pass',issues:reject?[{severity:'major',span:'synthetic unresolvable text',reason:'Injected rejection',claim_ids:[],suggested_action:'replace'}]:[],publish_recommendation:reject?'revise':'pass',...(system.includes('Also return quiz_status')?{quiz_status:'pass',quiz_issues:[]}:{})};}
  }
  await realFetch('${dbOrigin}/calls',{method:'POST',body:JSON.stringify({type})});return Response.json({id:'synthetic-news',usage:{prompt_tokens:100,completion_tokens:100},choices:[{finish_reason:'stop',message:{content:JSON.stringify(result)}}]});
 }return realFetch(input,init);
};`);
app=spawn(process.execPath,['--import',pathToFileURL(preload).href,'node_modules/next/dist/bin/next',...(process.env.DD_QA_DEV==='1'?['dev','--webpack']:['start']),'--port',port,'--hostname','127.0.0.1'],{env:{...process.env,...editorOwnerEnvironment,DEMO_MODE:'false',APP_URL:origin,CRON_SECRET:'synthetic-news-cron-key-for-qa',EDITOR_ACTION_SECRET:'synthetic-news-editor-password-for-qa',LLM_API_KEY:'synthetic-news-model',GEMINI_API_KEY:'',GOOGLE_API_KEY:'',GEMINI_FALLBACK_MODEL:'',NEXT_PUBLIC_SUPABASE_URL:dbOrigin,SUPABASE_SERVICE_ROLE_KEY:'sb_secret_news-test',DAILY_DIGEST_SUPABASE_URL:dbOrigin,DAILY_DIGEST_SUPABASE_SECRET_KEY:'sb_secret_news-test',READING_MODE:'public',WORKFLOW_LOCAL_BASE_URL:origin,WORKFLOW_LOCAL_DATA_DIR:resolve('.runtime/news-workflow-'+randomUUID()),WORKFLOW_TARGET_WORLD:'local',VERCEL:'',PORT:port},stdio:['ignore','pipe','pipe']});
app.stdout.on('data',d=>logs+=d);app.stderr.on('data',d=>logs+=d);
try{
 for(let i=0;;i++){if(app.exitCode!==null)throw Error('APP_EXITED:'+logs);try{if((await fetch(origin+'/login')).ok)break;}catch{}if(i>100)throw Error('START_FAILED');await delay(200);}
 if(serveOnly){console.log('Synthetic editorial preview ready: '+origin+'/editor');console.log('Test-only password: synthetic-news-editor-password-for-qa');await new Promise(resolve=>process.once('SIGINT',resolve));}
 else{
 if(automatic){
  const auth=editorOwnerCookie(origin);let cookie=auth.name+'='+auth.value;
  const call=async(data)=>{const r=await fetch(origin+'/api/editorial/news',{method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(data)});assert.ok(r.ok,await r.clone().text());return r.json();};
  const login=await fetch(origin+'/api/editorial/session',{method:'POST',headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify({secret:'synthetic-news-editor-password-for-qa'})});assert.equal(login.status,200);cookie+='; '+login.headers.get('set-cookie').split(';')[0];
  await call({action:'schedule',issueDate:today});
  let release,job;
  for(let i=0;i<240;i++){
   release=rows.get('dayday:web:v1:release:'+today);const plan=rows.get('dayday:web:v1:news:plan:'+today);job=plan?.jobId?rows.get('dayday:web:v1:job:'+plan.jobId):null;
   if(release)break;
   if(plan?.error&&job?.status==='needs_attention')throw Error('AUTOMATIC_FAILED:'+plan.error+' '+job.error);
   await delay(1500);
  }
  assert.ok(release,'automatic workflow did not publish');assert.equal(job.input.autoSelect,true);assert.equal(job.storyReplacements.length,1);assert.ok(Object.keys(job.storyTasks).length>=5);assert.equal(release.editions.flatMap(e=>e.articles).length,12);assert.equal(Object.values(release.quizzes).reduce((n,q)=>n+q.questions.length,0),36);assert.equal(release.pdfs.length,6);assert.equal(counts.select,9);
  for(const pdf of release.pdfs){const key=[...files.keys()].find(k=>k.endsWith(pdf.path));assert.ok(key,'PDF upload missing');assert.equal((await PDFDocument.load(files.get(key))).getPageCount(),2);}
  for(const e of release.editions)for(const a of e.articles){const asset=rows.get('dayday:web:v1:asset:'+a.image.assetId);assert.equal(asset.jobId,job.id);}
  const status=await fetch(origin+'/api/publication-status?date='+today).then(r=>r.json());assert.equal(status.status,'published');assert.deepEqual(status.counts,{articles:12,images:12,questions:36,pdfs:6,twoPagePdfs:6});
  console.log('PASS: AI-only scheduling, one shortlist, two concurrent story jobs, rejected-story replacement, transient recovery, twelve images, thirty-six questions and six real two-page PDFs published');
  await writeFile('output/news-workflow/automatic-proof.json',JSON.stringify({status,counts,replacements:job.storyReplacements,childJobs:Object.keys(job.storyTasks).length},null,2));
 }else if(process.env.DD_QA_SHARING_ONLY==='1'){
  pdfUploadRejectedOnce=true;finalPdfRejectedOnce=true;
  const release={version:1,jobId:randomUUID(),fingerprint:'f'.repeat(64),issueDate:today,createdAt:new Date().toISOString(),releasedAt:new Date().toISOString(),approvalMethod:'scheduled_auto',pdfs:[],editions:base.editions.map(e=>({...structuredClone(e),issueDate:today,reviewCopy:false,isDemo:false,publishedAt:today+'T04:00:00Z'}))};
  rows.set('dayday:web:v1:release:'+today,release);browser=await chromium.launch({executablePath:process.env.DD_CHROME||undefined});const context=await browser.newContext({viewport:{width:1440,height:1000}});await context.addCookies([editorOwnerCookie(origin)]);
  await verifySharingPrint({context,origin,issue:release.editions.find(e=>e.edition==='junior'),release,rows,files,counts,today});
 }else{
 let context,id;
 if(apiOnly){
  const authCookie=editorOwnerCookie(origin);let cookie=authCookie.name+'='+authCookie.value;const call=async(path,options={})=>{const r=await fetch(new URL(path,origin),{method:options.data?'POST':'GET',headers:{'Content-Type':'application/json',origin,cookie,...options.headers},...(options.data?{body:JSON.stringify(options.data)}:{})});if(r.headers.get('set-cookie'))cookie=authCookie.name+'='+authCookie.value+'; '+r.headers.get('set-cookie').split(';')[0];const bytes=Buffer.from(await r.arrayBuffer()),text=bytes.toString('utf8');return {status:()=>r.status,text:async()=>text,json:async()=>JSON.parse(text),body:async()=>bytes};};
  context={request:{get:call,post:call}};
  const login=await call('/api/editorial/session',{data:{secret:'synthetic-news-editor-password-for-qa'}});assert.equal(login.status(),200,await login.text());
  const refreshed=await call('/api/editorial/news',{data:{action:'refresh',issueDate:today,id:randomUUID()}});assert.equal(refreshed.status(),200,await refreshed.text());const {round}=await refreshed.json();
  assert.equal(round.candidates.length,10);assert.equal(round.selectionVersion,'body-mix-v3');assert.deepEqual(round.recommendations.map(r=>r.role),['current','discovery','life','wildcard']);assert.ok(round.candidates.every(c=>c.angle));
  const selected=await call('/api/editorial/news',{data:{action:'select',issueDate:today,roundId:round.id,ids:round.recommendedIds}});assert.equal(selected.status(),200,await selected.text());
  const generated=await call('/api/editorial/news',{data:{action:'generate',issueDate:today,roundId:round.id,ids:round.recommendedIds,direction:'',id:randomUUID()}});assert.equal(generated.status(),201,await generated.text());id=(await generated.json()).id;
 }else{
 browser=await chromium.launch({executablePath:process.env.DD_CHROME||undefined});context=await browser.newContext({viewport:{width:1440,height:1000}});await context.addCookies([editorOwnerCookie(origin)]);const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 assert.equal((await fetch(origin+'/api/internal/pdf',{method:'POST',body:'{}'})).status,401);assert.equal((await fetch(origin+'/api/editorial/news')).status,401);assert.equal((await fetch(origin+'/api/cron/daily')).status,401);
 await page.goto(origin+'/editor');await page.getByLabel('管理密碼',{exact:true}).fill('synthetic-news-editor-password-for-qa');await page.getByRole('button',{name:'解鎖',exact:true}).click();
 await page.getByRole('button',{name:'更新 shortlist',exact:true}).click();
 await page.locator('.news-story').nth(9).waitFor({timeout:120000});assert.equal(await page.locator('.news-story').count(),10);assert.equal(counts.select,9);
 await page.getByRole('button',{name:'LLM 幫我選四篇'}).click();await page.getByText('四篇選題已儲存，可立即生成。',{exact:true}).waitFor();
 const check=page.locator('.news-story input').first();await check.click();await page.getByText('選擇已儲存；未選滿四篇時，排程由 LLM 自動選題。',{exact:true}).waitFor();assert.equal(await check.isChecked(),false);await check.click();await page.getByText('四篇選題已儲存，可立即生成。',{exact:true}).waitFor();assert.equal(await check.isChecked(),true);
 console.log('PASS: source pool, ten-story shortlist and persisted manual selection');
 for(const width of [375,1440]){await page.setViewportSize({width,height:1000});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.screenshot({path:'output/news-workflow/shortlist-'+width+'.png',fullPage:true});}
 await page.getByRole('button',{name:'以這四篇生成三種程度'}).click();await page.waitForURL('**/editor/jobs/*',{timeout:120000});id=page.url().split('/').at(-1);await page.close();
 }
 console.log(apiOnly?'API selection saved; checking background execution':'Closed browser page; checking background execution');
 let job;
 for(let i=0;i<180;i++){
  const response=await context.request.get(origin+'/api/editorial/jobs/'+id);assert.equal(response.status(),200);job=(await response.json()).job;
  if(job.status==='needs_attention'&&!job.error?.startsWith('PDF_'))throw Error('JOB_FAILED:'+job.error);
  if(job.status==='needs_review')break;
  await delay(2000);
 }
 assert.equal(job.status,'needs_review');job=rows.get('dayday:web:v1:job:'+id);assert.equal(job.facts.length,4);assert.equal(job.pdfs.length,6);assert.equal(counts.select,9);assert.equal(counts.facts,4);assert.equal(counts.write,12);assert.equal(counts.review,12);assert.equal(counts.images,13);assert.equal(counts.rateLimits,1);assert.ok(job.events.some(e=>e.message.includes('HTTP 429')));assert.equal(Object.values(job.imageStates).filter(s=>s==='done').length,12);
 console.log('PASS: background completed twelve stories, twelve images and six PDFs');
 assert.equal(job.learningVersion,'quiz-v1');assert.equal(Object.keys(job.quizzes).length,12);assert.equal(Object.values(job.quizzes).reduce((n,q)=>n+q.questions.length,0),36);
 assert.equal(counts.networkFailures,1);assert.equal(Object.values(job.modelRecoveryCounts).reduce((n,v)=>n+v,0),1);
 const unknownTicket=[...rows.values()].flatMap(r=>r.reservations??[]).find(r=>r.jobId===id&&r.status==='unknown');assert.equal(unknownTicket.acknowledgement.actor,'workflow_bounded_retry');assert.ok(unknownTicket.tokens>0);
 console.log('PASS: provider timeout recovered automatically while preserving unknown usage and all completed model checkpoints');
 if(!apiOnly){
 let reviewPage=await context.newPage();reviewPage.setDefaultTimeout(30000);reviewPage.on('pageerror',e=>errors.push(e.message));await reviewPage.goto(origin+'/editor/jobs/'+id);await reviewPage.getByRole('heading',{name:today+' · 待你審閱',exact:true}).waitFor();
 assert.equal(await reviewPage.locator('.reading-quality').count(),4);assert.equal(await reviewPage.locator('.quiz-editor').count(),4);
 const reviewBefore=await context.request.get(origin+'/api/editorial/jobs/'+id).then(r=>r.json()),pdfBefore=JSON.stringify(job.pdfs),callBefore=JSON.stringify(counts);
 let editor=reviewPage.locator('.quiz-editor').first();await editor.locator('.quiz-question-editor>summary').first().click();const qform=editor.locator('.quiz-question-editor').first();const explanation=qform.locator('textarea[id$=explanation]');const editedExplanation=(await explanation.inputValue())+' Checked against the source.';await explanation.fill(editedExplanation);await qform.getByRole('button',{name:'保存第 1 題',exact:true}).click();await editor.getByText('已保存，請核對三題並通過。',{exact:true}).waitFor();await editor.locator('.quiz-review-preview').getByText(editedExplanation,{exact:true}).waitFor();
 const reviewAfter=await context.request.get(origin+'/api/editorial/jobs/'+id).then(r=>r.json());assert.equal(reviewAfter.fingerprint,reviewBefore.fingerprint);assert.notEqual(reviewAfter.learningFingerprint,reviewBefore.learningFingerprint);assert.equal(reviewAfter.canPublish,false);assert.equal(JSON.stringify(rows.get('dayday:web:v1:job:'+id).pdfs),pdfBefore);assert.equal(JSON.stringify(counts),callBefore);
 await editor.getByRole('button',{name:'已核對這篇三題，通過測驗審核',exact:true}).click();await editor.getByText('三題已核對通過。',{exact:true}).waitFor();await editor.getByText('已通過 · 人工核對',{exact:true}).waitFor();
 await editor.locator('.quiz-question-editor>summary').nth(1).click();const responsePromise=reviewPage.waitForResponse(r=>r.url().endsWith('/quizzes')&&r.request().method()==='POST');const requestPromise=reviewPage.waitForRequest(r=>r.url().endsWith('/quizzes')&&r.method()==='POST'&&r.postDataJSON().action==='regenerate');await editor.getByRole('button',{name:'只重生第 2 題',exact:true}).click();const questionRequest=(await requestPromise).postDataJSON();assert.equal((await responsePromise).status(),202);await reviewPage.close();
 for(let i=0;i<90;i++){const latest=rows.get('dayday:web:v1:job:'+id);if(latest.status==='needs_review'&&!latest.quizRequest&&counts.quiz===1)break;await delay(1000);}
 assert.equal(counts.quiz,1);assert.equal(rows.get('dayday:web:v1:job:'+id).status,'needs_review');assert.equal(JSON.stringify(rows.get('dayday:web:v1:job:'+id).pdfs),pdfBefore);assert.equal(counts.write,12);assert.equal(counts.review,12);
 const replay=await context.request.post(origin+'/api/editorial/jobs/'+id+'/quizzes',{headers:{origin},data:questionRequest});assert.equal(replay.status(),200,await replay.text());assert.equal((await replay.json()).alreadyCompleted,true);assert.equal(counts.quiz,1);
 reviewPage=await context.newPage();reviewPage.setDefaultTimeout(30000);reviewPage.on('pageerror',e=>errors.push(e.message));await reviewPage.goto(origin+'/editor/jobs/'+id);editor=reviewPage.locator('.quiz-editor').first();await editor.getByRole('button',{name:'已核對這篇三題，通過測驗審核',exact:true}).click();await editor.getByText('三題已核對通過。',{exact:true}).waitFor();assert.equal((await context.request.get(origin+'/api/editorial/jobs/'+id).then(r=>r.json())).canPublish,true);await reviewPage.close();
 console.log('PASS: 36 questions, private review editing/approval, one background question call and unchanged six PDFs');
 }

 const currentNews=await context.request.get(origin+'/api/editorial/news').then(r=>r.json());const earlier=await context.request.post(origin+'/api/editorial/news',{headers:{origin},data:{action:'settings',settings:{...currentNews.settings,selectionTime:'00:00',publishTime:'02:00'}}});assert.equal(earlier.status(),200,await earlier.text());
 const failedQuizJob=rows.get('dayday:web:v1:job:'+id),quizEntry=Object.values(failedQuizJob.quizzes)[0];
 quizEntry.questions.find(q=>q.kind==='vocabulary').term='not-in-final-glossary';quizEntry.review={by:'model',status:'needs_review',issues:['生詞題未使用最終單字表']};
 const paperBeforeRepair=JSON.stringify([failedQuizJob.editions,failedQuizJob.pdfs,failedQuizJob.reviews]),before={...counts},body={action:'schedule',issueDate:today};
 const schedule=await context.request.post(origin+'/api/editorial/news',{headers:{origin},data:body});assert.equal(schedule.status(),200,await schedule.text());const run=(await schedule.json()).runId;
 const again=await context.request.post(origin+'/api/editorial/news',{headers:{origin},data:body});assert.equal((await again.json()).runId,run);
 let release,lastPdfProgress=-1;
 // This test injects an upload failure during final printing. Allow the durable
 // retry plus six real Chromium exports on slower local machines.
 for(let i=0;i<240;i++){
  release=[...rows.values()].find(r=>r.issueDate===today&&r.approvalMethod==='scheduled_auto');if(release)break;
  const progress=[...files.keys()].filter(path=>path.includes('/published-')&&path.endsWith('.pdf')).length;
  if(progress!==lastPdfProgress){console.log('Final publication PDFs saved: '+progress+'/6');lastPdfProgress=progress;}
  await delay(2000);
 }
 assert.ok(release,'Scheduled automatic release did not complete');assert.equal(release.jobId,id);assert.deepEqual(counts,{...before,quiz:before.quiz+2});assert.equal(release.pdfs.length,6);
 const repairedJob=rows.get('dayday:web:v1:job:'+id);assert.equal(JSON.stringify([repairedJob.editions,repairedJob.pdfs,repairedJob.reviews]),paperBeforeRepair);assert.equal(Object.values(repairedJob.quizzes)[0].review.status,'pass');
 console.log('PASS: stale-glossary quiz repaired and independently reviewed before automatic publication; paid paper assets unchanged');
 let publicIssue;
 for(let attempt=0;attempt<45;attempt++){
  publicIssue=await fetch(origin+'/api/issues/latest?edition=junior').then(r=>r.json());
  if(publicIssue.issue?.issueDate===today&&publicIssue.issue.articles.every(a=>a.image.kind==='generated_illustration'&&a.image.rendition?.webPath))break;
  await delay(2000);
 }
 assert.equal(publicIssue.issue.issueDate,today,'Wait for public release cache invalidation, not just the database write');
 assert.equal(publicIssue.issue.reviewCopy,false);assert.equal(publicIssue.issue.articles.length,4);
 const publicQuizzes=await fetch(origin+'/api/issues/'+today+'/quizzes?edition=junior&revision='+publicIssue.issue.revision).then(r=>r.json());assert.equal(Object.keys(publicQuizzes.quizzes).length,4);assert.equal(Object.values(publicQuizzes.quizzes).reduce((n,q)=>n+q.questions.length,0),12);
 if(!apiOnly){const readerPage=await context.newPage();readerPage.setDefaultTimeout(30000);readerPage.on('pageerror',e=>errors.push(e.message));await readerPage.goto(origin+'/?edition=junior');await readerPage.locator('.reading-quiz').first().waitFor();assert.equal(await readerPage.locator('.reading-quiz').count(),4);await readerPage.close();}
 for(const image of publicIssue.issue.articles.map(a=>a.image)){assert.equal((await fetch(origin+image.rendition.webPath)).status,200);}
 for(const file of release.pdfs){const r=await fetch(origin+'/api/issues/'+today+'/pdf?edition='+file.edition+'&mode='+file.mode);assert.equal(r.status,200);const bytes=Buffer.from(await r.arrayBuffer());assert.ok((await PDFDocument.load(bytes)).getPageCount()>=1);await writeFile('output/news-workflow/'+file.edition+'-'+file.mode+'.pdf',bytes);}
 await verifySharingPrint({context,origin,issue:publicIssue.issue,release,rows,files,counts,today,apiOnly});
 const studyInput={action:'image-study',id,probeId:randomUUID(),storyId:job.facts[0].story_id,edition:'elementary',mode:'sheet',model:'black-forest-labs/flux.2-klein-4b'};
 const studyResponse=await context.request.post(origin+'/api/editorial/setup',{headers:{origin},data:studyInput});assert.equal(studyResponse.status(),200,await studyResponse.text());const study=await studyResponse.json();assert.equal(study.study.status,'generated');assert.equal(study.images.length,5);assert.equal(counts.images,14);
 for(const panel of study.images.filter(p=>p.key!=='original')){const response=await fetch(panel.url);assert.equal(response.status,200);const image=sharp(Buffer.from(await response.arrayBuffer())),meta=await image.metadata();assert.equal(meta.width,1024);assert.equal(meta.height,252);if(panel.key==='adult_study')assert.ok([...new Set(await image.removeAlpha().raw().toBuffer())].every(value=>value===0||value===255));}
 const repeatedStudy=await context.request.post(origin+'/api/editorial/setup',{headers:{origin},data:studyInput});assert.equal(repeatedStudy.status(),200);assert.equal(counts.images,14,'A study replay must never call the paid image model again');
 assert.ok(pdfUploadRejectedOnce);assert.ok(finalPdfRejectedOnce);assert.equal(new Set([...files.keys()].filter(path=>path.includes('/published-')).map(path=>path.split('/').slice(0,-1).join('/'))).size,1,'Final retries must reuse one publication folder and its receipts');assert.ok([...rows.keys()].some(k=>k.includes('pdf:render:')));assert.deepEqual(errors,[]);await writeFile('output/news-workflow/verification.json',JSON.stringify({syntheticExternalServices:true,realBrowser:!apiOnly,realWorkflow:true,realPdf:true,selectionVersion:'body-mix-v3',privatePdfWorker:true,recoveredPdfUpload:true,finalPublicationRetryUsedSameFolder:true,oneRequestFourPanels:true,adultPureBlackWhite:true,idempotentStudy:true,shortlist:10,manualSelectionSaved:true,continuedAfterPageClosed:!apiOnly,automaticRelease:true,idempotentSchedule:true,quizQuestions:36,questionEditing:!apiOnly,singleQuestionModelCalls:counts.quiz,pdfUnchangedByQuestionEdits:!apiOnly,counts,files:files.size,browserErrors:errors},null,2));
 console.log('PASS: pool → LLM shortlist → manual selection → closed page → durable workflow → 12 stories + 12 images + six PDFs → idempotent automatic release → public assets and downloads');
 }
 }
}catch(e){await writeFile('output/news-workflow/failure.log',logs+'\n'+e.stack);await writeFile('output/news-workflow/failure-state.json',JSON.stringify({counts,jobs:[...rows.values()].filter(r=>r.checkpoints)},null,2));throw e;}
finally{await browser?.close();app?.kill();db.close();}
