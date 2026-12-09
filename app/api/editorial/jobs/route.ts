import {startEdition} from '../../../../lib/editorial/background';
import {webReleases} from '../../../../lib/editorial/web-public';
import {z} from 'zod';
import {json} from '../../../../lib/api';
import {requireEditor,editorOrigin} from '../../../../lib/editorial/web-auth';
import {documentStore,WEB_PREFIX} from '../../../../lib/editorial/web-store';
import {createWebJob,saveJob} from '../../../../lib/editorial/web-jobs';
import type {WebJob} from '../../../../lib/editorial/web-types';
import {webError,requestBody} from '../../../../lib/editorial/web-api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){try{await requireEditor();const [jobs,releases]=await Promise.all([documentStore().list<WebJob>(WEB_PREFIX+'job:',['id','issueDate','status','createdAt','error','storyTask','storyStock']),webReleases()]);const published=new Set(releases.map(r=>r.jobId));return json({jobs:jobs.filter(j=>!j.storyTask&&!j.storyStock).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(j=>({id:j.id,issueDate:j.issueDate,status:published.has(j.id)?'published':j.status,createdAt:j.createdAt,error:j.error}))});}catch(e){return webError(e);}}
export async function POST(req:Request){try{editorOrigin(req);await requireEditor();const id=z.uuid().parse(req.headers.get('idempotency-key'));const store=documentStore(),job=await createWebJob(store,id,await requestBody(req));if(!job.execution){job.execution='workflow';await saveJob(store,job);}await startEdition(store,id);return json({job},201);}catch(e){return webError(e);}}
