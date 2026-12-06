// Called by the isolated news workflow harness after its synthetic release.
import assert from 'node:assert/strict';
import {writeFile,mkdir} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import sharp from 'sharp';
import {PDFDocument} from 'pdf-lib';
export async function verifySharingPrint({context,origin,issue,release,rows,files,counts,today,apiOnly=false}){
 const out='output/sharing-print-qa';await mkdir(out,{recursive:true});const before=JSON.stringify(counts),errors=[];
 if(!apiOnly){
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.__shared=data;}}));
 await page.goto(origin+'/?edition=junior');await page.locator('.article-sharing').first().waitFor();assert.equal(await page.locator('.article-sharing').count(),4);
 const share=page.locator('.article-sharing').first();await share.locator('summary').click();
 await share.getByRole('button',{name:'複製此版本連結',exact:true}).click();await share.getByText('已複製這篇文章與目前程度的連結。').waitFor();
 const link=await page.evaluate(()=>navigator.clipboard.readText());assert.equal(link,origin+'/issues/'+today+'?edition=junior#story-'+encodeURIComponent(issue.articles[0].storyId));
 assert.equal(new URL(await share.getByRole('link',{name:'LINE 分享'}).getAttribute('href')).searchParams.get('url'),link);
 await share.getByRole('button',{name:'系統分享',exact:true}).click();assert.equal((await page.evaluate(()=>window.__shared)).url,link);
 for(const [button,name] of [[share.getByRole('button',{name:'下載分享圖 PNG'}),'story.png']]){const download=page.waitForEvent('download');await button.click();await (await download).saveAs(out+'/'+name);const meta=await sharp(out+'/'+name).metadata();assert.equal(meta.width,1080);assert.equal(meta.height,1080);}
 for(const width of [375,1440]){await page.setViewportSize({width,height:900});await page.screenshot({path:out+'/share-'+width+'.png',fullPage:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}
 while(await page.getByRole('button',{name:'讀完了 ○',exact:true}).count())await page.getByRole('button',{name:'讀完了 ○',exact:true}).first().click();
 const completed=page.getByRole('button',{name:'分享今日成果',exact:true});await completed.waitFor();const download=page.waitForEvent('download');await completed.click();await (await download).saveAs(out+'/completed.png');assert.equal((await sharp(out+'/completed.png').metadata()).width,1080);
 // Follow the copied link to the same story and edition in a fresh page.
 const target=await context.newPage();await target.goto(link);await target.locator('#story-'+issue.articles[0].storyId).waitFor();assert.match(await target.locator('.edition-picker button[aria-pressed=true]').innerText(),/國中版\s*A2/);await target.close();
 // Verify graceful clipboard fallback, without touching the operating system UI.
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Denied for test');}}}));await share.getByRole('button',{name:'複製此版本連結'}).click();await share.getByRole('textbox',{name:'此篇文章分享連結'}).waitFor();assert.equal(await share.getByRole('textbox').inputValue(),link);await page.close();
 const noShare=await context.newPage();await noShare.addInitScript(()=>Object.defineProperty(navigator,'share',{configurable:true,value:undefined}));await noShare.goto(origin+'/?edition=junior');await noShare.locator('.article-sharing').first().waitFor();assert.equal(await noShare.getByRole('button',{name:'系統分享',exact:true}).count(),0);await noShare.close();
 }
 // Seed seven synthetic published issues; no real historical release is touched.
 const end=new Date(today+'T12:00:00Z');end.setUTCDate(end.getUTCDate()-end.getUTCDay());const sunday=end.toISOString().slice(0,10);
 for(let i=6;i>=0;i--){const day=new Date(end);day.setUTCDate(day.getUTCDate()-i);const date=day.toISOString().slice(0,10),copy=structuredClone(release);copy.issueDate=date;copy.editions=copy.editions.map(e=>({...e,issueDate:date,publishedAt:date+'T04:00:00Z',reviewCopy:false}));rows.set('dayday:web:v1:release:'+date,copy);}
 const key='dayday:web:v1:weekly-vocabulary:'+sunday,headers={authorization:'Bearer synthetic-news-cron-key-for-qa'};
 assert.equal((await context.request.get(origin+'/api/cron/weekly-vocabulary')).status(),401);
 const cron=await context.request.get(origin+'/api/cron/weekly-vocabulary',{headers});assert.equal(cron.status(),200);const cronRun=(await cron.json()).runId;
 if(today!==sunday)assert.equal(cronRun,null,'Weekdays must not enqueue a weekly job');
 assert.equal((await context.request.post(origin+'/api/internal/weekly-vocabulary',{data:{date:sunday}})).status(),401);
 const first=await context.request.post(origin+'/api/internal/weekly-vocabulary',{headers,data:{date:sunday}});assert.equal(first.status(),202,await first.text());const run=(await first.json()).runId;if(today===sunday)assert.equal(run,cronRun,'The dedicated cron and recovery route share one idempotent run');
 const again=await context.request.post(origin+'/api/internal/weekly-vocabulary',{headers,data:{date:sunday}});assert.equal((await again.json()).runId,run);
 for(let i=0;i<120&&rows.get(key)?.status!=='ready';i++)await delay(1000);
 const weekly=rows.get(key);assert.equal(weekly?.status,'ready',JSON.stringify(weekly));const storedBefore=[...files.keys()].filter(path=>path.startsWith('issue-files/weekly-vocabulary/')).length;assert.equal(storedBefore,3);
 const pageCounts={};for(const edition of ['elementary','junior','senior']){assert.equal(weekly.snapshot.editions[edition].words.length,56);const response=await context.request.get(origin+'/api/weekly-vocabulary/'+sunday+'?edition='+edition);assert.equal(response.status(),200);const bytes=await response.body();pageCounts[edition]=(await PDFDocument.load(bytes)).getPageCount();assert.equal(pageCounts[edition],weekly.files[edition].pages);assert.ok(pageCounts[edition]>=5&&pageCounts[edition]<=7);await writeFile(out+'/weekly-'+edition+'.pdf',bytes);}
 const retry=await context.request.post(origin+'/api/internal/weekly-vocabulary',{headers,data:{date:sunday,attempt:1}});assert.equal(retry.status(),202);await delay(1500);assert.equal([...files.keys()].filter(path=>path.startsWith('issue-files/weekly-vocabulary/')).length,storedBefore);
 assert.equal((await context.request.get(origin+'/api/weekly-vocabulary/'+sunday+'?edition=wrong')).status(),400);
 if(!apiOnly){const archive=await context.newPage();await archive.goto(origin+'/issues');await archive.getByRole('link',{name:'小學版 PDF · 7 期／56 詞',exact:true}).waitFor();await archive.screenshot({path:out+'/archive.png',fullPage:true});await archive.close();}
 assert.equal(JSON.stringify(counts),before,'Sharing and weekly PDFs must not call text/image models');assert.deepEqual(errors,[]);
 await writeFile(out+'/verification.json',JSON.stringify({syntheticServices:true,realBrowser:!apiOnly,sharePng1080:!apiOnly,clipboard:!apiOnly,clipboardFallback:!apiOnly,systemShareMocked:!apiOnly,unsupportedShareHidden:!apiOnly,editionAndStoryLink:!apiOnly,completionCard:!apiOnly,weeklyWorkflow:true,weeklyRunIdempotent:true,weeklyFiles:3,wordsPerEdition:56,pageCounts,zeroModelCalls:true,browserErrors:errors},null,2));
 console.log(apiOnly?'PASS: independent weekly API/workflow, 56 words per grade and three reusable PDFs without model calls':'PASS: share links/cards, completion card, independent weekly workflow, 56 words per grade and three reusable PDFs');
}
