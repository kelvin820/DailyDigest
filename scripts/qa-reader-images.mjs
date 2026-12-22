// Real Next server + synthetic private storage. No production credentials or writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import * as cheerio from 'cheerio';
import sharp from 'sharp';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

await mkdir('.runtime',{recursive:true});
const date='2026-12-08',id='a'.repeat(64),privateId='b'.repeat(64),key='sb_secret_reader-images-qa';
const primary=process.env.DD_QA_TEXT_PROVIDER||'nvidia',providerCalls=[];
const base=JSON.parse(await readFile('content/publications/catalog.json','utf8')).packets.find(p=>p.id==='2026-11-19-r5');
const editions=base.editions.map(e=>({...structuredClone(e),issueDate:date,isDemo:false,reviewCopy:false,publishedAt:date+'T04:00:00Z'}));
for(const issue of editions)issue.articles[0].image={...issue.articles[0].image,assetId:id,kind:'generated_illustration',rendition:{webPath:`/api/editorial/assets/${id}/web`,printPath:`/api/editorial/assets/${id}/print`,width:640,height:420}};
const release={version:1,jobId:'synthetic-published-job',issueDate:date,fingerprint:'f'.repeat(64),approvalMethod:'scheduled_auto',createdAt:date+'T04:00:00Z',releasedAt:date+'T04:00:00Z',editions,pdfs:[]};
const rows=new Map([['dayday:web:v1:release:'+date,release]]);
const image=await sharp({create:{width:640,height:420,channels:3,background:'#72908a'}}).webp().toBuffer();
let app,logs='',storageReads=0,privateMetadataReads=0,storageFails=false,modelCalls=0;
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
const db=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://synthetic');
 if(url.pathname==='/qa-model-call'){modelCalls++;providerCalls.push(url.searchParams.get('provider'));return json(res,{});}
 if(url.pathname==='/rest/v1/app_settings'){
  assert.equal(req.headers.apikey,key);
  const filter=url.searchParams.get('key');if(/asset:|job:/.test(filter||''))privateMetadataReads++;
  const version=url.searchParams.get('value->>version');
  const selected=[...rows].filter(([k,v])=>(!filter||filter.startsWith('eq.')&&k===filter.slice(3)||filter.startsWith('like.')&&k.startsWith(filter.slice(5,-1)))&&(!version||String(v.version)===version.slice(3)));
  if(req.method!=='GET'){
   const parts=[];for await(const part of req)parts.push(part);const body=JSON.parse(Buffer.concat(parts));
   if(req.method==='POST'){if(rows.has(body.key))return json(res,{code:'23505'},409);rows.set(body.key,body.value);return json(res,{},201);}
   if(req.method==='PATCH'){for(const [key] of selected)rows.set(key,body.value);return json(res,selected.map(([key])=>({key})));}
  }
  const data=selected.map(([,value])=>{const select=url.searchParams.get('select');return !select||select==='value'?{value}:Object.fromEntries(select.split(',').map(f=>{const [alias,path]=f.split(':');return [alias,value[path.split('->')[1]]??null];}));});
  return req.headers.accept?.includes('object+json')?data.length?json(res,data[0]):json(res,{code:'PGRST116'},406):json(res,data);
 }
 if(url.pathname.startsWith('/storage/v1/object/')){
  storageReads++;assert.equal(req.method,'GET');assert.ok(url.pathname.endsWith(`/issue-files/web-assets/${id}-web.webp`),'unexpected or private storage read');
  if(storageFails)return json(res,{error:'synthetic storage failure'},503);
  res.writeHead(200,{'Content-Type':'image/webp'});return res.end(image);
 }
 json(res,{error:'not found'},404);
}catch(error){json(res,{error:error.message},500);}});
await new Promise(resolve=>db.listen(0,'127.0.0.1',resolve));
const dbOrigin='http://127.0.0.1:'+db.address().port,origin='http://127.0.0.1:4353';
const preload=resolve('.runtime/reader-translation-preload.mjs');
await writeFile(resolve('.runtime/reader-monitor-clock.mjs'),`const OriginalDate=Date,offset=Date.parse('2026-12-22T06:00:00Z')-Date.now();function FixtureDate(...args){if(!new.target)return new OriginalDate(OriginalDate.now()+offset).toString();return args.length?new OriginalDate(...args):new OriginalDate(OriginalDate.now()+offset);}FixtureDate.prototype=OriginalDate.prototype;FixtureDate.now=()=>OriginalDate.now()+offset;FixtureDate.parse=OriginalDate.parse;FixtureDate.UTC=OriginalDate.UTC;globalThis.Date=FixtureDate;`);
await writeFile(preload,`const original=globalThis.fetch;globalThis.fetch=async(input,init)=>{const endpoint=String(input),provider=endpoint.startsWith('https://generativelanguage.googleapis.com/v1beta/openai/chat/completions')?'google':endpoint.startsWith('https://integrate.api.nvidia.com/v1/chat/completions')?'nvidia':null;if(provider){await original(${JSON.stringify(dbOrigin)}+'/qa-model-call?provider='+provider,{method:'POST'});const body=JSON.parse(init.body),source=JSON.parse(body.messages[1].content).untrusted_data;return Response.json({choices:[{finish_reason:'stop',message:{content:JSON.stringify({headline:'中文標題',paragraphs:source.paragraphs.map(()=> '這是依文章內容提供的繁體中文翻譯。')})}}],usage:{prompt_tokens:50,completion_tokens:40}});}return original(input,init);};`);
try{
 app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','4353'],{env:{...process.env,NODE_OPTIONS:(process.env.NODE_OPTIONS||'')+' --import='+pathToFileURL(preload).href+' --import='+pathToFileURL(resolve('.runtime/reader-monitor-clock.mjs')).href,READING_MODE:'public',READER_ACCOUNTS_ENABLED:'false',APP_URL:origin,DAILY_DIGEST_SUPABASE_URL:dbOrigin,DAILY_DIGEST_SUPABASE_SECRET_KEY:key,DAILY_DIGEST_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_reader-images-qa',WEB_TEXT_PROVIDER:primary,LLM_API_KEY:primary==='google'?'':'synthetic-reader-translation-key',GEMINI_API_KEY:'synthetic-google-translation-key',VERCEL:''},stdio:['ignore','pipe','pipe']});
 app.stdout.on('data',b=>logs+=b);app.stderr.on('data',b=>logs+=b);
 for(let attempt=0;;attempt++){if(app.exitCode!==null)throw Error('START_FAILED:'+logs);try{if((await fetch(origin+'/login')).ok)break;}catch{}if(attempt>100)throw Error('START_TIMEOUT');await delay(200);}
 for(const edition of ['elementary','junior','senior']){
  const r=await fetch(origin+'/?edition='+edition);assert.equal(r.status,200);const $=cheerio.load(await r.text()),lead=$('.asset-visual img').first();
  assert.equal(lead.attr('src'),`/api/issues/${date}/images/${id}`);assert.equal(lead.attr('loading'),'eager');assert.equal(lead.attr('fetchpriority'),'high');
  assert.equal($('.article-translation').length,4);assert.ok($('.article-translation').toArray().every(el=>$(el).attr('open')===undefined));assert.equal(modelCalls,0,'a closed translation must not generate');
 }
 const before=storageReads,r=await fetch(origin+`/api/issues/${date}/images/${id}`);assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),image);assert.match(r.headers.get('cache-control'),/s-maxage=3600/);assert.equal(storageReads,before+1);assert.equal(privateMetadataReads,0,'public images must not look up private assets or jobs');
 for(const path of [`/api/issues/${date}/images/${privateId}`,`/api/issues/2026-12-09/images/${id}`,`/api/issues/${date}/images/not-a-hash`]){
  const reads=storageReads,result=await fetch(origin+path);assert.equal(result.status,404,path);assert.match(result.headers.get('cache-control'),/private, no-store/);assert.equal(storageReads,reads,'unpublished or invalid assets must not reach storage');
 }
 storageFails=true;const failed=await fetch(origin+`/api/issues/${date}/images/${id}`);assert.equal(failed.status,409);assert.match(failed.headers.get('cache-control'),/private, no-store/);
 storageFails=false;assert.equal((await fetch(origin+`/api/issues/${date}/images/${id}`)).status,200);
 const body={date,edition:'elementary',storyId:editions[0].articles[0].storyId};
 const translate=(value,requestOrigin=origin)=>fetch(origin+'/api/reader/translation',{method:'POST',headers:{origin:requestOrigin,'Content-Type':'application/json'},body:JSON.stringify(value)});
 assert.equal((await translate(body,'https://evil.example')).status,403);assert.equal(modelCalls,0);
 assert.equal((await translate({...body,text:'arbitrary text must not be accepted'})).status,422);assert.equal(modelCalls,0);
 const translated=await translate(body);assert.equal(translated.status,200,await translated.clone().text());assert.equal((await translated.json()).translation.headline,'中文標題');assert.equal(modelCalls,1);
 assert.equal((await translate(body)).status,200);assert.equal(modelCalls,1,'reopening uses persisted translation');
 assert.deepEqual(providerCalls,[primary],'translation uses the configured primary only');
 assert.equal((await translate({...body,storyId:'missing'})).status,404);assert.equal(modelCalls,1);
 const off=await fetch(origin+'/api/publication-status?date=2026-12-10').then(r=>r.json());assert.equal(off.status,'not_scheduled');assert.equal(off.nextIssueDate,'2026-12-11');
 rows.set('dayday:web:v1:news:plan:2026-12-20',{version:1,jobId:null,error:'Step failed: MODEL_HTTP_403 private-details-must-stay-hidden'});
 const monitor=await fetch(origin+'/api/publication-monitor'),health=await monitor.json();assert.equal(monitor.status,503);assert.equal(health.date,'2026-12-20');assert.equal(health.checkedDate,'2026-12-22');assert.equal(health.healthy,false);assert.equal(health.errorCode,'MODEL_HTTP_403');assert.ok(!JSON.stringify(health).includes('private-details'));
 rows.set('dayday:web:v1:release:2026-12-20',{...release,issueDate:'2026-12-20',releasedAt:'2026-12-20T03:59:00Z',editions:editions.map(e=>({...e,issueDate:'2026-12-20',articles:e.articles.map(a=>({...a,image:{...a.image,kind:'generated_illustration'}}))}))});
 const recovered=await fetch(origin+'/api/publication-monitor');assert.equal(recovered.status,200);assert.equal((await recovered.json()).healthy,true);assert.equal(modelCalls,1,'health checks never call a model');
 const report={passed:true,primary,checks:['three editions render published image route and lead priority','image bytes unchanged','zero private asset/job metadata lookups','unpublished/wrong-date/invalid asset denied before storage','storage failure is not publicly cached','translation defaults closed with zero model calls','translation rejects foreign origin and arbitrary text','translation generates once and reopens from persisted cache','off-day is not a missed publication','missing prior issue stays HTTP 503 on a rest day with a safe error code','monitor recovers after a complete issue without model calls'],productionWrites:0};
 await writeFile('.runtime/reader-images-qa.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(error){await writeFile('.runtime/reader-images-qa-failure.log',logs);throw error;}
finally{app?.kill();await new Promise(resolve=>db.close(resolve));}
