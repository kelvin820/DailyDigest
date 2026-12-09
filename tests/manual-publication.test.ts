import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {hash} from '../lib/pipeline/state.mjs';
import {publicationCatalog} from '../lib/publications/catalog';
import {importReviewPacket,advanceWebJob,jobFingerprint,jobKey,releaseKey,retryWebPdfs} from '../lib/editorial/web-jobs';
import {queuePublication,preparePublicationEdition,finishPublication,failPublication,attachPublishedPdfs,publicationTaskKey,type PublicationTask} from '../lib/editorial/manual-publication';
import {WEB_PREFIX,type DocumentStore} from '../lib/editorial/web-store';
import {newsPlanKey,emptyNewsPlan} from '../lib/editorial/news-config';
import type {WebJob,WebPdf} from '../lib/editorial/web-types';
class MemoryStore implements DocumentStore {
 rows=new Map<string,unknown>();
 async get<T>(key:string){return structuredClone(this.rows.get(key) as T??null);}
 async create<T extends {version:number}>(key:string,value:T){if(this.rows.has(key))return false;this.rows.set(key,structuredClone(value));return true;}
 async compare<T extends {version:number}>(key:string,version:number,value:T){if((this.rows.get(key) as T)?.version!==version)return false;this.rows.set(key,structuredClone(value));return true;}
 async list<T>(prefix:string){return [...this.rows].filter(([key])=>key.startsWith(prefix)).map(([,v])=>structuredClone(v) as T);}
}
const receipts=(id:string,edition:string,folder=''):WebPdf[]=>['color','ink'].map(mode=>({edition,mode:mode as 'color'|'ink',path:`web-editorial/${id}/${folder?folder+'/':''}${edition}-${mode}.pdf`,sha256:'a'.repeat(64),pages:2}));
async function ready(){const store=new MemoryStore(),id=randomUUID(),base=publicationCatalog.packets.find(p=>p.id==='2026-11-19-r5')!;await importReviewPacket(store,id,base.id,base.fingerprint);for(let i=0;i<3;i++)await advanceWebJob(store,id,{render:async(j,e)=>receipts(j.id,e)});return {store,id,job:(await store.get<WebJob>(jobKey(id)))!};}
test('articles publish before PDFs, vocabulary is optional, and failed background files never unpublish the issue',async()=>{
 const {store,id,job}=await ready(),usage=structuredClone(job.usage);
 job.pdfs=[];job.status='needs_attention';job.error='PDF_OVERFLOW';
 for(const e of job.editions)for(const a of e.articles)a.vocabulary=[];
 store.rows.set(jobKey(id),job);const fp=jobFingerprint(job);
 await queuePublication(store,id,fp);const release=await finishPublication(store,id,fp);
 assert.equal(release.pdfs.length,0);assert.equal(release.pdfStatus,'pending');
 const snapshot=structuredClone(release.editions),at=release.releasedAt;
 await preparePublicationEdition(store,id,fp,'elementary',async(j,e,folder)=>receipts(j.id,e,folder));
 let current=await attachPublishedPdfs(store,id,fp);assert.equal(current.pdfs.length,2);
 await assert.rejects(preparePublicationEdition(store,id,fp,'junior',async(j,e,folder)=>{store.rows.set(WEB_PREFIX+'pdf:render:'+hash({id,edition:e,folder,fingerprint:fp,releasedAt:j.editions[0].publishedAt}),{version:1,pdfs:receipts(id,e,folder).filter(p=>p.mode==='color')});throw Error('PDF_OVERFLOW');}),/PDF_OVERFLOW/);
 await preparePublicationEdition(store,id,fp,'senior',async(j,e,folder)=>receipts(j.id,e,folder));
 current=await attachPublishedPdfs(store,id,fp,'PDF_OVERFLOW');
 assert.equal(current.pdfs.length,5);assert.equal(current.pdfStatus,'failed');
 assert.deepEqual(current.editions,snapshot);assert.equal(current.releasedAt,at);
 assert.deepEqual((await store.get<WebJob>(jobKey(id)))!.usage,usage);
});

test('manual publication checkpoints survive a failed edition; retries reuse finished files and publish once',async()=>{
 const {store,id,job}=await ready(),fingerprint=jobFingerprint(job),models=structuredClone(job.usage),calls:string[]=[];
 const q=await queuePublication(store,id,fingerprint);assert.equal(q.attempt,1);assert.equal((await queuePublication(store,id,fingerprint)).attempt,1);
 await store.create(newsPlanKey(job.issueDate),{...emptyNewsPlan(job.issueDate),version:1,jobId:id,error:'old PDF failure'});
 const render=async(j:WebJob,e:'elementary'|'junior'|'senior',folder:string)=>{calls.push(e);return receipts(j.id,e,folder);};
 await preparePublicationEdition(store,id,fingerprint,'elementary',render);
 await assert.rejects(()=>preparePublicationEdition(store,id,fingerprint,'junior',async()=>{throw Object.assign(Error('PDF_LAYOUT_FAILED'),{pdfDiagnostic:{stage:'LAYOUT',mode:'ink',detail:'FONT_NOT_LOADED:Proof CJK'}});}),/PDF_LAYOUT_FAILED/);
 await failPublication(store,id,fingerprint,Error('PDF_LAYOUT_FAILED'));
 const failed=(await store.get<PublicationTask>(publicationTaskKey(id,fingerprint)))!;assert.equal(failed.pdfs.length,2);assert.match(failed.error!,/FONT_NOT_LOADED/);
 assert.equal((await queuePublication(store,id,fingerprint)).attempt,2);
 for(const edition of ['elementary','junior','senior'] as const)await preparePublicationEdition(store,id,fingerprint,edition,render);
 assert.deepEqual(calls,['elementary','junior','senior']);const release=await finishPublication(store,id,fingerprint);assert.equal(release.pdfs.length,6);
 assert.equal((await finishPublication(store,id,fingerprint)).releasedAt,release.releasedAt);
 assert.equal((await store.get<{error:string|null}>(newsPlanKey(job.issueDate)))!.error,null);
 assert.equal((await store.get<PublicationTask>(publicationTaskKey(id,fingerprint)))!.status,'published');assert.match((await store.get<PublicationTask>(publicationTaskKey(id,fingerprint)))!.failures![0].detail,/FONT_NOT_LOADED/);
 assert.deepEqual((await store.get<WebJob>(jobKey(id)))!.usage,models);
});
test('changed review versions cannot release and incomplete images cannot be retried as a PDF problem',async()=>{
 const {store,id,job}=await ready(),fingerprint=jobFingerprint(job);await queuePublication(store,id,fingerprint);
 const changed=structuredClone(job);changed.editions[0].articles[0].headline+=' changed';store.rows.set(jobKey(id),changed);
 await assert.rejects(()=>finishPublication(store,id,fingerprint),/REVIEW_VERSION_CHANGED/);assert.equal(await store.get(releaseKey(job.issueDate)),null);
 job.input={kind:'news',issueDate:job.issueDate,roundId:randomUUID(),sourceIds:['1','2','3','4'],direction:'',imageGeneration:true,autoSelect:false};job.status='needs_attention';job.error='AI_IMAGES_INCOMPLETE';job.imageStates={'elementary:first':'done','junior:first':'failed'};store.rows.set(jobKey(id),job);
 await assert.rejects(()=>retryWebPdfs(store,id),/AI_IMAGES_INCOMPLETE/);
 assert.equal((await store.get<WebJob>(jobKey(id)))!.status,'needs_attention');
});
