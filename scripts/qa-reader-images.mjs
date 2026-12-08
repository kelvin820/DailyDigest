// Real Next server + synthetic private storage. No production credentials or writes.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import * as cheerio from 'cheerio';
import sharp from 'sharp';

await mkdir('.runtime',{recursive:true});
const date='2026-12-08',id='a'.repeat(64),privateId='b'.repeat(64),key='sb_secret_reader-images-qa';
const base=JSON.parse(await readFile('content/publications/catalog.json','utf8')).packets.find(p=>p.id==='2026-11-19-r5');
const editions=base.editions.map(e=>({...structuredClone(e),issueDate:date,isDemo:false,reviewCopy:false,publishedAt:date+'T04:00:00Z'}));
for(const issue of editions)issue.articles[0].image={...issue.articles[0].image,assetId:id,kind:'generated_illustration',rendition:{webPath:`/api/editorial/assets/${id}/web`,printPath:`/api/editorial/assets/${id}/print`,width:640,height:420}};
const release={version:1,jobId:'synthetic-published-job',issueDate:date,fingerprint:'f'.repeat(64),approvalMethod:'scheduled_auto',createdAt:date+'T04:00:00Z',releasedAt:date+'T04:00:00Z',editions,pdfs:[]};
const rows=new Map([['dayday:web:v1:release:'+date,release]]);
const image=await sharp({create:{width:640,height:420,channels:3,background:'#72908a'}}).webp().toBuffer();
let app,logs='',storageReads=0,privateMetadataReads=0,storageFails=false;
const json=(res,value,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
const db=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://synthetic');
 if(url.pathname==='/rest/v1/app_settings'){
  assert.equal(req.method,'GET');assert.equal(req.headers.apikey,key);
  const filter=url.searchParams.get('key');if(/asset:|job:/.test(filter||''))privateMetadataReads++;
  const selected=[...rows].filter(([k])=>!filter||filter.startsWith('eq.')&&k===filter.slice(3)||filter.startsWith('like.')&&k.startsWith(filter.slice(5,-1)));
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
try{
 app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','4353'],{env:{...process.env,READING_MODE:'public',READER_ACCOUNTS_ENABLED:'false',APP_URL:origin,DAILY_DIGEST_SUPABASE_URL:dbOrigin,DAILY_DIGEST_SUPABASE_SECRET_KEY:key,DAILY_DIGEST_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_reader-images-qa',VERCEL:''},stdio:['ignore','pipe','pipe']});
 app.stdout.on('data',b=>logs+=b);app.stderr.on('data',b=>logs+=b);
 for(let attempt=0;;attempt++){if(app.exitCode!==null)throw Error('START_FAILED:'+logs);try{if((await fetch(origin+'/login')).ok)break;}catch{}if(attempt>100)throw Error('START_TIMEOUT');await delay(200);}
 for(const edition of ['elementary','junior','senior']){
  const r=await fetch(origin+'/?edition='+edition);assert.equal(r.status,200);const $=cheerio.load(await r.text()),lead=$('.asset-visual img').first();
  assert.equal(lead.attr('src'),`/api/issues/${date}/images/${id}`);assert.equal(lead.attr('loading'),'eager');assert.equal(lead.attr('fetchpriority'),'high');
 }
 const before=storageReads,r=await fetch(origin+`/api/issues/${date}/images/${id}`);assert.equal(r.status,200);assert.deepEqual(Buffer.from(await r.arrayBuffer()),image);assert.match(r.headers.get('cache-control'),/s-maxage=3600/);assert.equal(storageReads,before+1);assert.equal(privateMetadataReads,0,'public images must not look up private assets or jobs');
 for(const path of [`/api/issues/${date}/images/${privateId}`,`/api/issues/2026-12-09/images/${id}`,`/api/issues/${date}/images/not-a-hash`]){
  const reads=storageReads,result=await fetch(origin+path);assert.equal(result.status,404,path);assert.match(result.headers.get('cache-control'),/private, no-store/);assert.equal(storageReads,reads,'unpublished or invalid assets must not reach storage');
 }
 storageFails=true;const failed=await fetch(origin+`/api/issues/${date}/images/${id}`);assert.equal(failed.status,409);assert.match(failed.headers.get('cache-control'),/private, no-store/);
 storageFails=false;assert.equal((await fetch(origin+`/api/issues/${date}/images/${id}`)).status,200);
 const report={passed:true,checks:['three editions render published image route and lead priority','image bytes unchanged','zero private asset/job metadata lookups','unpublished/wrong-date/invalid asset denied before storage','storage failure is not publicly cached'],productionWrites:0};
 await writeFile('.runtime/reader-images-qa.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(error){await writeFile('.runtime/reader-images-qa-failure.log',logs);throw error;}
finally{app?.kill();await new Promise(resolve=>db.close(resolve));}
