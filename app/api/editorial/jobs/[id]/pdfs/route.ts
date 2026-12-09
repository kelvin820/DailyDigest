import {z} from 'zod';
import {editorOrigin,requireEditor} from '../../../../../../lib/editorial/web-auth';
import {documentStore,changeDocument} from '../../../../../../lib/editorial/web-store';
import {jobKey,releaseKey} from '../../../../../../lib/editorial/web-jobs';
import type {WebJob,WebRelease} from '../../../../../../lib/editorial/web-types';
import {startPublishedPdfs} from '../../../../../../lib/editorial/background';
import {requestBody,webError} from '../../../../../../lib/editorial/web-api';
import {invalidateWebReleases} from '../../../../../../lib/editorial/web-public';
export async function POST(request:Request,{params}:{params:Promise<{id:string}>}){try{
 editorOrigin(request);await requireEditor();const {fingerprint}=z.object({fingerprint:z.string().regex(/^[a-f0-9]{64}$/)}).strict().parse(await requestBody(request));
 const id=z.uuid().parse((await params).id),store=documentStore(),job=await store.get<WebJob>(jobKey(id),['issueDate']);if(!job)throw Error('NOT_FOUND');
 const release=await store.get<WebRelease>(releaseKey(job.issueDate));if(release?.jobId!==id||release.fingerprint!==fingerprint)throw Error('REVIEW_VERSION_CHANGED');
 if(release.pdfs.length===6)return Response.json({status:'ready'});
 await startPublishedPdfs(store,id,fingerprint,true);
 await changeDocument<WebRelease>(store,releaseKey(job.issueDate),()=>release,r=>{if(r.jobId!==id||r.fingerprint!==fingerprint)throw Error('REVIEW_VERSION_CHANGED');r.pdfStatus='pending';r.pdfError=null;});invalidateWebReleases();
 return Response.json({status:'pending'},{status:202});
}catch(e){return webError(e);}}
