import {unstable_cache,revalidateTag} from 'next/cache';
import type {Edition} from '../../config/editions';
import {editionSchema} from '../schemas/edition';
import {databaseConfigured,databaseConfiguration,documentStore,WEB_PREFIX} from './web-store';
import type {WebRelease} from './web-types';

type ReleaseIndex=Pick<WebRelease,'issueDate'|'jobId'|'approvalMethod'>;
const approved=(r:ReleaseIndex)=>r.approvalMethod==='web_manual'||r.approvalMethod==='scheduled_auto';
const cachedReleaseIndex=unstable_cache(async()=>{
 if(!databaseConfigured())return [];
 const rows=await documentStore().list<ReleaseIndex>(WEB_PREFIX+'release:',['issueDate','jobId','approvalMethod']);
 return rows.filter(r=>approved(r)&&/^\d{4}-\d{2}-\d{2}$/.test(r.issueDate)).sort((a,b)=>b.issueDate.localeCompare(a.issueDate));
},['dayday-release-index-v1',databaseConfiguration().url||'unconfigured'],{revalidate:60,tags:['dayday-public-releases']});
const cachedRelease=unstable_cache(async(date:string)=>{
 if(!databaseConfigured()||!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
 const row=await documentStore().get<WebRelease>(WEB_PREFIX+'release:'+date);
 if(!row||!approved(row)||row.editions.length!==3)return null;
 return {...row,editions:row.editions.map(i=>editionSchema.parse(i))};
},['dayday-public-release-v1',databaseConfiguration().url||'unconfigured'],{revalidate:60,tags:['dayday-public-releases']});
function logReadFailure(error:unknown){const code=error instanceof Error?error.message:'';console.error('public_archive_fallback',{code:/^DATABASE_[A-Z_]+$/.test(code)?code:'DATABASE_READ_FAILED'});}
export async function webReleases(){try{return await cachedReleaseIndex();}catch(e){logReadFailure(e);return [];}}
export async function webRelease(date:string){try{return await cachedRelease(date);}catch(e){logReadFailure(e);return null;}}
export function invalidateWebReleases(){revalidateTag('dayday-public-releases',{expire:0});}
export async function webPublishedIssue(edition:Edition,date?:string){
 const target=date??(await webReleases())[0]?.issueDate;if(!target)return null;
 return (await webRelease(target))?.editions.find(i=>i.edition===edition)??null;
}
