// Isolated Next.js/browser/Auth API integration. No external email or production database.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import {randomUUID,createHmac} from 'node:crypto';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {chromium} from 'playwright';
import {setTimeout as delay} from 'node:timers/promises';
import {fixtureQuestions} from '../tests/helpers/quizzes.mjs';
import {createHash} from 'node:crypto';
const restricted=process.argv.includes('--test-only'),googleOnly=process.argv.includes('--google-only');
const oauthRequests=[],oauthCodes=new Map();let oauthUser; 
const siteOnly=process.argv.includes('--site-only');
const ownerOnly=process.argv.includes('--owner-only'),missingOwner=process.argv.includes('--owner-missing');
const revoked=new Set(),setupToken=String(Date.now()+600000)+'.'+'s'.repeat(43);
const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const shift=n=>{const d=new Date(today+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
const template=JSON.parse(await readFile('content/publications/catalog.json','utf8')).releases.at(-1);
const ids={alice:randomUUID(),bob:randomUUID(),paid:randomUUID(),expired:randomUUID(),unverified:randomUUID()},records=new Map(),releases=new Map(),emails=[];
for(const day of [today,shift(-6),shift(-7)]){
 const r={...structuredClone(template),version:1,issueDate:day,jobId:randomUUID(),approvalMethod:'scheduled_auto'};
 r.editions=r.editions.map(e=>({...e,issueDate:day,reviewCopy:false,publishedAt:today+'T04:00:00Z'}));
 r.quizzes=Object.fromEntries(r.editions.flatMap(e=>e.articles.map(a=>[e.edition+':'+a.storyId,{version:'quiz-v1',sourceHash:createHash('sha256').update(JSON.stringify([a.headline,a.bodyParagraphs,a.vocabulary])).digest('hex'),questions:fixtureQuestions(a),review:{status:'pass',by:'model',issues:[]}}])));
 releases.set('dayday:web:v1:release:'+day,r);
}
const user=id=>({id,aud:'authenticated',role:'authenticated',email:id===ids.unverified?'alice@example.test':Object.entries(ids).find(([,v])=>v===id)?.[0]+'@example.test',email_confirmed_at:id===ids.unverified?null:'2026-01-01T00:00:00Z',app_metadata:{},user_metadata:{},created_at:'2026-01-01T00:00:00Z'});
const jwt=id=>{const p=Buffer.from(JSON.stringify({sub:id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000)})).toString('base64url'),s='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.'+p;return s+'.'+createHmac('sha256','synthetic').update(s).digest('base64url');};
const session=id=>({access_token:jwt(id),refresh_token:'test-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:user(id)});
const json=(res,data,status=200)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
const service=createServer(async(req,res)=>{try{
 const url=new URL(req.url,'http://localhost'),parts=[];for await(const part of req)parts.push(part);const text=Buffer.concat(parts).toString();
 if(url.pathname==='/auth/v1/user'){try{const id=JSON.parse(Buffer.from(req.headers.authorization.split(' ')[1].split('.')[1],'base64url')).sub;if(!Object.values(ids).includes(id)||revoked.has(id))return json(res,{message:'invalid'},401);return json(res,user(id));}catch(e){console.log('synthetic auth error',e.message);return json(res,{message:'invalid'},401);}}
 if(url.pathname==='/auth/v1/otp'){emails.push({body:JSON.parse(text),redirect:url.searchParams.get('redirect_to')});return json(res,{});}
 if(url.pathname==='/auth/v1/authorize'){
  assert.equal(url.searchParams.get('provider'),'google');assert.equal(url.searchParams.get('prompt'),'select_account');assert.equal(url.searchParams.has('login_hint'),false);assert.equal(url.searchParams.has('skip_http_redirect'),false);
  assert.deepEqual(url.searchParams.get('scopes').split(' ').sort(),['email','openid','profile']);assert.equal(url.searchParams.get('code_challenge_method'),'s256');
  const callback=new URL(url.searchParams.get('redirect_to'));assert.equal(callback.origin,origin);assert.equal(callback.pathname,'/auth/callback');assert.equal(callback.searchParams.get('method'),'google');
  const code='google-'+randomUUID(),challenge=url.searchParams.get('code_challenge');assert.ok(challenge);oauthRequests.push({challenge,callback:callback.href});oauthCodes.set(code,{challenge,id:oauthUser||ids.alice});callback.searchParams.set('code',code);res.writeHead(303,{Location:callback.href});return res.end();
 }
 if(url.pathname==='/auth/v1/token'){
  const input=JSON.parse(text);if(input.auth_code?.startsWith('google-')){
   const flow=oauthCodes.get(input.auth_code),challenge=createHash('sha256').update(input.code_verifier||'').digest('base64url');
   if(!flow||flow.challenge!==challenge)return json(res,{error:'invalid_grant',error_description:'Invalid synthetic PKCE exchange'},400);
   oauthCodes.delete(input.auth_code);return json(res,session(flow.id));
  }
  return json(res,session(ids.alice));
 }
 if(url.pathname==='/auth/v1/logout'){res.writeHead(204);return res.end();}
 if(url.pathname==='/rest/v1/site_members')return json(res,null);
 if(url.pathname==='/rest/v1/reader_entitlements'){const id=url.searchParams.get('user_id')?.slice(3);return json(res,id===ids.paid?{plan:'paid',status:'active',paid_until:null}:id===ids.expired?{plan:'paid',status:'active',paid_until:'2020-01-01T00:00:00Z'}:null);}
 if(url.pathname==='/rest/v1/app_settings'){
 const key=url.searchParams.get('key'),select=url.searchParams.get('select'),found=[...releases].filter(([k])=>!key||key.startsWith('eq.')&&k===key.slice(3)||key.startsWith('like.')&&k.startsWith(key.slice(5,-1))).map(([,v])=>!select||select==='value'?{value:v}:Object.fromEntries(select.split(',').map(field=>{const [alias,path]=field.split(':');return [alias,v[path.split('->')[1]]??null];})));
 return json(res,req.headers.accept?.includes('object+json')?found[0]??null:found);
 }
 if(url.pathname==='/rest/v1/reader_records'){
 const id=url.searchParams.get('user_id')?.slice(3),data=[...records.values()].filter(r=>r.user_id===id).sort((a,b)=>a.record_key.localeCompare(b.record_key));return json(res,data);
 }
 if(url.pathname==='/rest/v1/rpc/reader_sync_apply'){
 const {owner_id,operations}=JSON.parse(text);for(const o of operations){const key=owner_id+':'+o.key,old=records.get(key);if(!old||o.changed_at>old.changed_at||o.changed_at===old.changed_at&&o.op_id>old.op_id)records.set(key,{user_id:owner_id,record_key:o.key,value:o.value,changed_at:o.changed_at,op_id:o.op_id});}
 return json(res,null);
 }
 return json(res,{message:'not found: '+url.pathname},404);
 }catch(e){json(res,{message:e.message},500);}});
await new Promise(r=>service.listen(0,'127.0.0.1',r));const dbOrigin='http://127.0.0.1:'+service.address().port,origin='http://127.0.0.1:4351';
const anon=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from('{"role":"anon"}').toString('base64url')+'.synthetic';
const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','4351'],{env:{...process.env,READING_MODE:'public',READER_ACCOUNTS_ENABLED:siteOnly?'false':'true',READER_AUTH_TEST_EMAIL:restricted||googleOnly?'alice@example.test':'',GOOGLE_LOGIN_ENABLED:googleOnly?'true':'false',APP_URL:origin,DAILY_DIGEST_SUPABASE_URL:dbOrigin,DAILY_DIGEST_SUPABASE_SECRET_KEY:'sb_secret_accounts-qa',DAILY_DIGEST_SUPABASE_PUBLISHABLE_KEY:anon,EDITOR_ACTION_SECRET:'synthetic-accounts-editor-secret-qa',EDITOR_OWNER_EMAIL:missingOwner?'':'alice@example.test',EDITOR_OWNER_USER_ID:'',EDITOR_SETUP_TOKEN:setupToken,VERCEL:''},stdio:['ignore','pipe','pipe']});
let logs='',browser;app.stdout.on('data',d=>logs+=d);app.stderr.on('data',d=>logs+=d);
await mkdir('output/accounts-qa',{recursive:true});
try{
 for(let i=0;;i++){try{if((await fetch(origin+'/login')).ok)break;}catch{}if(i>120)throw Error('APP_START_FAILED '+logs);await delay(250);}
 browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
 const contexts=[],errors=[];async function context(id){const c=await browser.newContext({viewport:{width:1280,height:960}});contexts.push(c);if(id)await c.addCookies([{name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(session(id))).toString('base64url'),url:origin,sameSite:'Lax'}]);return c;}
 if(siteOnly){
 const guest=await context(),page=await guest.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin+'/');
 const nav=page.getByRole('navigation',{name:'讀者導覽'});
 assert.equal(await nav.locator('a[href="/editor"],a[href="/review"],a[href="/admin"]').count(),0);
 assert.equal(await page.locator('.site-management,a[href="/editor"]').count(),0,'No management link in public footer');
 for(const path of ['/review','/review/'+template.packetId,'/review/benchmarks/unknown']){
  const response=await guest.request.get(origin+path,{maxRedirects:0});assert.equal(response.status(),307,path);assert.equal(new URL(response.headers().location,origin).pathname,'/account');
 }
 const editor=await context(ids.alice),expires=String(Date.now()+3600000),token=expires+'.'+createHmac('sha256','synthetic-accounts-editor-secret-qa').update('dayday-editor:'+expires+':owner:'+ids.alice).digest('hex');
 await editor.addCookies([{name:'dayday_editor',value:token,url:origin,httpOnly:true,sameSite:'Strict'}]);
 assert.equal((await editor.request.get(origin+'/review',{maxRedirects:0})).status(),200,'Unlocked editor retains review access');
 for(const path of ['/about','/disclaimer','/privacy','/terms','/login','/account','/issues']){
  await page.goto(origin+path);assert.equal(await page.getByRole('navigation',{name:'網站資訊'}).count(),1,path);
  assert.equal(await page.getByRole('heading',{name:'登入 DayDay',exact:true}).count(),0);
  assert.equal(await page.getByRole('heading',{name:'我的 DayDay',exact:true}).count(),0);
 }
 for(const width of [1280,390]){
  await page.setViewportSize({width,height:960});
  for(const [path,name]of [['/','home'],['/about','about'],['/login','login'],['/account','account'],['/privacy','privacy']]){
   await page.goto(origin+path);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),path+' mobile overflow');
   await page.screenshot({path:'output/accounts-qa/site-'+name+'-'+width+'.png',fullPage:true});
  }
 }
 assert.equal((await guest.request.get(origin+'/robots.txt')).status(),200);assert.equal(emails.length,0);assert.deepEqual(errors,[]);
 await writeFile('output/accounts-qa/site-report.json',JSON.stringify({passed:true,checks:['reader-only top navigation','no public management entry','owner and review guard with accounts disabled','unlocked review access','information pages and footers','login/account branding','desktop/mobile layout'],externalEmails:0,productionWrites:0},null,2));console.log('Public-site browser/access checks passed');
 }else if(googleOnly){
 const auth=await context(),page=await auth.newPage();
 records.set(ids.alice+':edition',{user_id:ids.alice,record_key:'edition',value:'junior',changed_at:new Date().toISOString(),op_id:randomUUID()});
 await page.goto(origin+'/login?next='+encodeURIComponent('/account'));
 await page.getByRole('button',{name:'使用 Google 登入',exact:true}).waitFor();
 assert.equal(await page.getByLabel('電子郵件',{exact:true}).isVisible(),false,'Email is a collapsed fallback');
 for(const width of [390,1280]){await page.setViewportSize({width,height:960});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'output/accounts-qa/google-login-'+width+'.png',fullPage:true});}
 await page.getByText('改用電子郵件登入',{exact:true}).click();assert.equal(await page.getByLabel('電子郵件',{exact:true}).isVisible(),true);
 const expires=String(Date.now()+60000),cookie=expires+'.'+createHmac('sha256','synthetic-accounts-editor-secret-qa').update('dayday-editor:'+expires+':owner:'+ids.alice).digest('hex');
 await auth.addCookies([{name:'dayday_editor',value:cookie,url:origin,httpOnly:true,sameSite:'Strict'}]);
 await page.getByRole('button',{name:'使用 Google 登入',exact:true}).click();await page.waitForURL(origin+'/account');await page.getByText('alice@example.test',{exact:true}).waitFor();await page.getByText(/已同步到帳號/).waitFor();
 assert.equal(oauthRequests.length,1);assert.equal(emails.length,0);assert.equal((await auth.cookies()).find(c=>c.name==='sb-127-auth-token').httpOnly,true);
 assert.equal((await auth.cookies()).some(c=>c.name==='dayday_editor'),false,'Google login must not retain an old editor unlock');
 const initial=await (await auth.request.get(origin+'/api/reader/sync')).json();assert.equal(initial.ownerId,ids.alice);assert.ok(initial.records.some(o=>o.key==='edition'&&o.value==='junior'),'Existing account records must remain');
 await page.getByRole('link',{name:'進入編輯室 →',exact:true}).waitFor();assert.equal((await (await auth.request.get(origin+'/api/editorial/session')).json()).unlocked,false);
 await page.goto(origin+'/?edition=elementary');await page.getByText(/已同步到帳號/).waitFor();await page.getByRole('button',{name:'讀完了 ○',exact:true}).first().click();await page.locator('.vocab-save button').first().click();
 for(let i=0;i<50&&!([...records.values()].some(r=>r.record_key.startsWith('card:')));i++)await delay(200);
 const second=await context(),p2=await second.newPage();await p2.goto(origin+'/login?next='+encodeURIComponent('/?edition=elementary'));await p2.getByRole('button',{name:'使用 Google 登入',exact:true}).click();await p2.waitForURL(origin+'/?edition=elementary');await p2.waitForFunction(()=>document.querySelector('progress')?.value===1);await p2.getByText(/1 個收藏/).waitFor();assert.ok([...records.values()].every(r=>r.user_id===ids.alice));
 const denied=await context(),dp=await denied.newPage();oauthUser=ids.bob;await dp.goto(origin+'/login');await dp.getByRole('button',{name:'使用 Google 登入',exact:true}).click();await dp.getByText('目前僅開放指定且已驗證的測試帳號，請改用受邀帳號登入。',{exact:true}).waitFor();assert.equal((await denied.request.get(origin+'/api/reader/sync')).status(),401);oauthUser=ids.alice;
 const lost=await context(),lp=await lost.newPage(),lostCode='google-'+randomUUID();oauthCodes.set(lostCode,{id:ids.alice,challenge:oauthRequests[0].challenge});await lp.goto(origin+'/auth/callback?method=google&code='+lostCode);await lp.getByText('Google 登入未完成，請重新選擇帳號再試。',{exact:true}).waitFor();assert.equal((await lost.request.get(origin+'/api/reader/sync')).status(),401);
 await lp.goto(origin+'/auth/callback?method=google&error=access_denied&error_description=UNTRUSTED_PROVIDER_MESSAGE');await lp.getByText('你已取消 Google 登入，可重新選擇帳號或繼續以訪客閱讀。',{exact:true}).waitFor();assert.equal((await lp.locator('body').innerText()).includes('UNTRUSTED_PROVIDER_MESSAGE'),false);
 const external=await context(),ep=await external.newPage();await ep.goto(origin+'/login?next='+encodeURIComponent('https://evil.example.test/'));await ep.getByRole('button',{name:'使用 Google 登入',exact:true}).click();await ep.waitForURL(origin+'/account');
 assert.equal(emails.length,0);await writeFile('output/accounts-qa/google-report.json',JSON.stringify({passed:true,checks:['Google primary and email fallback','minimal scopes and PKCE challenge','HTTP-only session','same account UUID and retained records','two Google sessions sync reads/vocabulary','private test restriction and owner-only entry','old editor unlock cleared','missing verifier and canceled callback','no external next redirect','390/1280 layout'],externalEmails:0,productionWrites:0,realGoogleOAuth:false},null,2));console.log('Google OAuth browser/API checks passed');
 }else if(ownerOnly){
 const password='synthetic-accounts-editor-secret-qa',guest=await context(),owner=await context(ids.alice);
 const expires=String(Date.now()+3600000),legacy=expires+'.'+createHmac('sha256',password).update('dayday-editor:'+expires).digest('hex');
 const bound=expires+'.'+createHmac('sha256',password).update('dayday-editor:'+expires+':owner:'+ids.alice).digest('hex');
 const page=await guest.newPage();
 for(const path of ['/','/about','/account','/issues','/login']){await page.goto(origin+path);assert.equal(await page.locator('a[href="/editor"]').count(),0,path+' must not expose management');}
 const paths=['/editor','/editor/setup','/editor/accounts','/editor/jobs/'+randomUUID(),'/review','/review/'+template.packetId,'/review/benchmarks/unknown'];
 for(const path of paths){const r=await guest.request.get(origin+path,{maxRedirects:0});assert.equal(r.status(),307,path);assert.equal(new URL(r.headers().location,origin).pathname,'/account');}
 if(missingOwner){
  for(const c of [guest,owner])assert.equal((await c.request.post(origin+'/api/editorial/session',{headers:{origin},data:{secret:password}})).status(),503);
  await writeFile('output/accounts-qa/owner-missing-report.json',JSON.stringify({passed:true,checks:['missing owner configuration fails closed'],externalEmails:0,productionWrites:0},null,2));
 }else{
  for(const c of [guest,await context(ids.bob),await context(ids.paid),await context(ids.unverified)]){
   await c.addCookies([{name:'dayday_editor',value:bound,url:origin,httpOnly:true,sameSite:'Strict'}]);
   for(const path of ['/api/editorial/session','/api/editorial/jobs','/api/editorial/status'])assert.equal((await c.request.get(origin+path)).status(),401,path+' owner must be required even with an editor cookie');
   assert.equal((await c.request.post(origin+'/api/editorial/session',{headers:{origin},data:{secret:password}})).status(),401,'Correct password alone must not unlock');
   assert.equal((await c.request.post(origin+'/api/editorial/setup',{headers:{origin},data:{action:'inspect',secret:password}})).status(),401,'Setup password must not bypass owner check');
   assert.equal((await c.request.get(origin+'/review',{maxRedirects:0})).status(),307);
   const p=await c.newPage();await p.goto(origin+'/account');assert.equal(await p.locator('a[href="/editor"]').count(),0);await p.close();
  }
  const op=await owner.newPage();await op.goto(origin+'/account');await op.getByRole('link',{name:'進入編輯室 →',exact:true}).waitFor();
  await op.goto(origin+'/about');assert.equal(await op.locator('a[href="/editor"]').count(),0,'Even the owner sees a reader-only public footer');
  await op.goto(origin+'/editor');await op.getByLabel('管理密碼',{exact:true}).waitFor();
  assert.equal((await owner.request.get(origin+'/review',{maxRedirects:0})).status(),307);
  await owner.addCookies([{name:'dayday_editor',value:legacy,url:origin,httpOnly:true,sameSite:'Strict'}]);
  assert.equal((await owner.request.get(origin+'/api/editorial/jobs')).status(),401,'Old password-only cookie must be invalid');
  assert.equal((await owner.request.post(origin+'/api/editorial/session',{headers:{origin},data:{secret:password}})).status(),200);
  assert.equal((await owner.request.get(origin+'/api/editorial/jobs')).status(),200);
  assert.equal((await owner.request.get(origin+'/api/editorial/status')).status(),200);
  assert.equal((await owner.request.get(origin+'/review',{maxRedirects:0})).status(),200);
  const automation=await guest.request.post(origin+'/api/editorial/setup',{headers:{origin,authorization:'Bearer '+setupToken},data:{action:'reader-status'}});assert.equal(automation.status(),200,'Existing scoped automation remains functional');
  assert.equal((await guest.request.post(origin+'/api/editorial/session',{headers:{origin,authorization:'Bearer '+setupToken},data:{secret:password}})).status(),401,'Automation cannot create an interactive editor session');
  revoked.add(ids.alice);assert.equal((await owner.request.get(origin+'/api/editorial/jobs')).status(),401,'Revoked Auth session must invalidate editor access');revoked.delete(ids.alice);
  await op.goto(origin+'/account');await op.getByRole('button',{name:'登出這個裝置',exact:true}).click();await op.waitForURL(origin+'/');assert.equal((await owner.cookies()).some(c=>c.name==='dayday_editor'),false);
  assert.equal((await owner.request.get(origin+'/api/editorial/jobs')).status(),401);
  await writeFile('output/accounts-qa/owner-report.json',JSON.stringify({passed:true,checks:['no public management links','guest/reader/paid/unverified owner denial','password-only and stolen-cookie rejection','owner-only account entry','owner plus password access','revoked session and logout rejection','scoped automation preserved'],externalEmails:0,productionWrites:0},null,2));
 }
 assert.equal(emails.length,0);console.log('Owner-only management checks passed');
 }else if(restricted){
 const denied=await context(ids.bob);
 assert.equal((await denied.request.get(origin+'/api/reader/sync')).status(),401,'Existing non-test sessions must not access cloud records');
 assert.equal((await denied.request.get(origin+'/api/issues/'+shift(-6))).status(),401);
 const auth=await context(),page=await auth.newPage();await page.goto(origin+'/login');
 await page.getByText('目前為內部測試，僅開放指定帳號登入。',{exact:true}).waitFor();
 await page.getByLabel('電子郵件',{exact:true}).fill('bob@example.test');await page.getByRole('button',{name:'寄送登入連結'}).click();
 await page.getByText('此預備版僅供指定帳號測試。',{exact:true}).waitFor();assert.equal(emails.length,0,'Rejected addresses must not invoke email provider');
 await page.getByLabel('電子郵件',{exact:true}).fill('ALICE@example.test');await page.getByRole('button',{name:'寄送登入連結'}).click();
 await page.getByText(/登入信已寄出/).waitFor();assert.equal(emails.length,1);assert.equal(emails[0].body.email,'alice@example.test');assert.equal(new URL(emails[0].redirect).origin,origin);
 await page.goto(origin+'/auth/callback?code=synthetic&next=%2Faccount');await page.getByRole('heading',{name:'我的帳號',exact:true}).waitFor();await page.getByText('alice@example.test',{exact:true}).waitFor();
 assert.equal(new URL(page.url()).origin,origin);await page.getByText(/已同步到帳號/).waitFor();assert.equal((await auth.request.get(origin+'/api/reader/sync')).status(),200);
 assert.equal((await auth.cookies()).find(c=>c.name==='sb-127-auth-token').httpOnly,true);
 await writeFile('output/accounts-qa/test-only-report.json',JSON.stringify({passed:true,checks:['non-test login rejected before email','non-test existing session denied','normalized allowed email','PKCE callback and HTTP-only cookie','allowed account sync'],externalEmails:0,productionWrites:0},null,2));console.log('Internal-only account checks passed');
 }else{
 const guest=await context(),free=await context(ids.alice),paid=await context(ids.paid),expired=await context(ids.expired);
 for(const [c,recent,old]of [[guest,401,401],[free,200,403],[paid,200,200],[expired,200,403]]){
 assert.equal((await c.request.get(origin+'/api/issues/'+today)).status(),200);
 assert.equal((await c.request.get(origin+'/api/issues/'+shift(-6))).status(),recent);
 assert.equal((await c.request.get(origin+'/api/issues/'+shift(-7))).status(),old);
 assert.equal((await c.request.get(origin+'/api/issues/2026-11-19/pdf?edition=elementary')).status(),old===200?200:old);
 }
 const pdf=Object.values(template.pdfPaths)[0];assert.equal((await guest.request.get(origin+pdf)).status(),401);
 const forbidden=await free.request.post(origin+'/api/reader/sync',{headers:{origin},data:{ownerId:ids.bob,operations:[]}});assert.equal(forbidden.status(),403);
 assert.equal((await free.request.post(origin+'/api/reader/sync',{data:{ownerId:ids.alice,operations:[]}})).status(),403);
 const bad=await free.request.post(origin+'/api/reader/sync',{headers:{origin},data:{ownerId:ids.alice,operations:[{key:'plan',value:'paid',changed_at:new Date().toISOString(),op_id:randomUUID()}]}});assert.equal(bad.status(),422);
 const page=await free.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/?edition=elementary');await page.getByText(/已同步到帳號/).waitFor();
 assert.equal(await page.getByLabel('本機讀者',{exact:true}).count(),0);
 await page.getByRole('button',{name:'讀完了 ○',exact:true}).first().click();
 await page.locator('.vocab-save button').first().click();
 const quiz=page.locator('.reading-quiz').first();await quiz.locator('summary').first().click();
 for(let i=0;i<3;i++)await quiz.locator('.quiz-question').nth(i).locator('.quiz-options button').nth(i).click();
 for(let i=0;i<40&&!([...records.values()].some(r=>r.user_id===ids.alice&&r.record_key.startsWith('card:')));i++)await delay(250);
 assert.ok([...records.values()].some(r=>r.user_id===ids.alice&&r.record_key.startsWith('card:')));
 const second=await context(ids.alice),p2=await second.newPage();await p2.goto(origin+'/?edition=elementary');await p2.waitForFunction(()=>document.querySelector('progress')?.value===1);await p2.getByText(/1 個收藏/).waitFor();
 await p2.locator('.reading-quiz').first().locator('summary').first().click();await p2.getByText(/本篇測驗 3／3/).waitFor();
 await p2.locator('.vocab-save button[aria-pressed="true"]').first().click();
 for(let i=0;i<40&&!([...records.values()].some(r=>r.user_id===ids.alice&&r.record_key.startsWith('card:')&&r.value===null));i++)await delay(250);
 await page.reload();await page.getByText(/0 個收藏/).waitFor();await page.waitForFunction(()=>document.querySelector('progress')?.value===1);
 let offline=true;await page.route('**/api/reader/sync',route=>offline?route.abort():route.continue());
 await page.getByRole('button',{name:'讀完了 ○',exact:true}).first().click();await delay(1800);
 await p2.getByRole('button',{name:'讀完了 ○',exact:true}).last().click();await delay(1800);
 offline=false;await page.evaluate(()=>window.dispatchEvent(new Event('online')));await page.waitForFunction(()=>document.querySelector('progress')?.value===3);
 const bob=await context(ids.bob),pb=await bob.newPage();await pb.goto(origin+'/?edition=elementary');await pb.getByText(/已同步到帳號/).waitFor();assert.equal(await pb.locator('progress').getAttribute('value'),'0');
 const auth=await context(),login=await auth.newPage();
 await login.goto(origin+'/?edition=elementary');await login.locator('.article').nth(2).getByRole('button',{name:'讀完了 ○',exact:true}).click();
 await login.goto(origin+'/login');await login.getByLabel('電子郵件',{exact:true}).fill('alice@example.test');await login.getByRole('button',{name:'寄送登入連結'}).click();await login.getByText(/登入信已寄出/).waitFor();assert.equal(emails.length,1);assert.ok(emails[0].redirect.startsWith(origin+'/auth/callback'));
 await login.goto(origin+'/auth/callback?code=synthetic&next=%2Faccount');await login.getByRole('heading',{name:'我的帳號',exact:true}).waitFor();
 assert.equal(new URL(login.url()).origin,origin,'Auth callback must retain the public site origin even when Next normalizes request.url to localhost');
 await login.getByText('alice@example.test',{exact:true}).waitFor();
 assert.equal((await auth.cookies()).find(c=>c.name==='sb-127-auth-token').httpOnly,true);
 await login.getByText(/已同步到帳號/).waitFor();
 assert.equal([...records.values()].filter(r=>r.user_id===ids.alice&&r.record_key.startsWith('read:')&&r.value).length,3,'Guest history must not be silently imported');
 await login.getByRole('button',{name:'匯入這個瀏覽器的閱讀紀錄',exact:true}).click();
 for(let i=0;i<40&&[...records.values()].filter(r=>r.user_id===ids.alice&&r.record_key.startsWith('read:')&&r.value).length!==4;i++)await delay(250);
 assert.equal([...records.values()].filter(r=>r.user_id===ids.alice&&r.record_key.startsWith('read:')&&r.value).length,4);
 await login.getByRole('region',{name:'最近瀏覽'}).getByRole('link').first().waitFor();
 await login.getByRole('button',{name:'登出這個裝置'}).click();await login.waitForURL(origin+'/');assert.equal((await auth.request.get(origin+'/api/reader/sync')).status(),401);
 await page.screenshot({path:'output/accounts-qa/reader.png',fullPage:false});await pb.goto(origin+'/account');await pb.screenshot({path:'output/accounts-qa/account.png',fullPage:false});
 assert.deepEqual(errors,[]);await rm('output/accounts-qa/failure.txt',{force:true});await writeFile('output/accounts-qa/report.json',JSON.stringify({passed:true,checks:['guest/free/paid/expired access','direct PDF protected','owner binding and CSRF','reject self-upgrade','one guest reader','two-device reads, vocabulary and quizzes','deletion tombstones','offline merge','account isolation','email PKCE callback and HTTP-only session','explicit guest import after successful cloud pull','recent browsing history','logout'],externalEmails:0,productionWrites:0},null,2));console.log('Account browser/API checks passed');
 }
}catch(e){await writeFile('output/accounts-qa/failure.txt',String(e.stack));throw e;}
finally{if(browser)await browser.close();app.kill();service.closeAllConnections();await new Promise(r=>service.close(r));await writeFile('output/accounts-qa/app.log',logs);}
