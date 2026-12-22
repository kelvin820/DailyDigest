import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {json} from '../../../../lib/api';
import {taipeiDate} from '../../../../lib/content/metrics';
import {requireEditor,editorOrigin,validSetupAuthorization} from '../../../../lib/editorial/web-auth';
import {documentStore,changeDocument,WEB_PREFIX} from '../../../../lib/editorial/web-store';
import {webError,requestBody} from '../../../../lib/editorial/web-api';
import {newsSources,newsTopics,newsSettingsSchema,getNewsSettings,saveNewsSettings,newsPlanKey,newsRoundKey,emptyNewsPlan,newsRoundView,type NewsPlan,type NewsRound} from '../../../../lib/editorial/news-config';
import {refreshNewsRound,selectNews,replaceNewsStory} from '../../../../lib/editorial/news';
import {createWebJob,jobKey,releaseKey} from '../../../../lib/editorial/web-jobs';
import type {WebJob,WebRelease} from '../../../../lib/editorial/web-types';
import {completedArticleCount} from '../../../../lib/editorial/article-progress';
import {storyProgress} from '../../../../lib/editorial/story-tasks';
import {startEdition,startDaily} from '../../../../lib/editorial/background';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=300;
const schema=z.discriminatedUnion('action',[
 z.object({action:z.literal('inspect'),issueDate:z.iso.date()}).strict(),
 z.object({action:z.literal('settings'),settings:newsSettingsSchema}).strict(),
 z.object({action:z.literal('refresh'),issueDate:z.iso.date(),id:z.uuid()}).strict(),
 z.object({action:z.literal('preview'),issueDate:z.iso.date(),id:z.uuid()}).strict(),
 z.object({action:z.literal('select'),issueDate:z.iso.date(),roundId:z.uuid(),ids:z.array(z.string()).max(4),by:z.enum(['manual','llm']).default('manual')}).strict(),
 z.object({action:z.literal('replace'),issueDate:z.iso.date(),roundId:z.uuid(),id:z.string(),reason:z.string().trim().min(1).max(200)}).strict(),
 z.object({action:z.literal('generate'),issueDate:z.iso.date(),roundId:z.uuid(),ids:z.array(z.string()).length(4),direction:z.string().max(1200).default(''),id:z.uuid()}).strict(),
 z.object({action:z.literal('schedule'),issueDate:z.iso.date()}).strict(),
]);
async function state(date:string){
 const store=documentStore(),[settings,plan]=await Promise.all([getNewsSettings(store),store.get<NewsPlan>(newsPlanKey(date))]);
 const [round,job,release]=await Promise.all([plan?.roundId?store.get<NewsRound>(newsRoundKey(plan.roundId)):null,plan?.jobId?store.get<WebJob>(jobKey(plan.jobId),['id','status','error','facts','editions','imageStates','pdfs','events','storyTasks']):null,store.get<WebRelease>(releaseKey(date),['jobId'])]);const published=!!release;
 const children=job?.storyTasks&&!job.editions.length?await storyProgress(store,job):null;
 const saved=job&&!job.editions.length?await store.get<Pick<WebJob,'checkpoints'>>(jobKey(job.id),['checkpoints']):null;
 const progress=job?{id:job.id,status:job.status,error:job.error,facts:job.facts.length,articles:completedArticleCount({...job,checkpoints:saved?.checkpoints}),imagesDone:Object.values(job.imageStates??{}).filter(v=>v==='done').length,imagesFailed:Object.values(job.imageStates??{}).filter(v=>v==='failed').length,pdfs:job.pdfs.length,lastEvent:published?'已發布，讀者可下載正式 PDF。':job.events.at(-1)?.message}:null;
 return {settings,plan,round:newsRoundView(round),published,progress:progress&&children?{...progress,...children}:progress,sources:newsSources.map(({id,name,categories})=>({id,name,categories})),topics:newsTopics};
}
export async function GET(req:Request){try{
 await requireEditor();const query=new URL(req.url).searchParams,date=z.iso.date().parse(query.get('date')||taipeiDate());
 if(query.get('diagnostics')==='1'){
  const rounds=await documentStore().list<NewsRound>(WEB_PREFIX+'news:round:',['id','purpose','issueDate','createdAt','status','error','stage','usage','failures','selectionCheckpoint','selectionCheckpoints','invalidReplies','preselectedIds','readCandidates','resumedFrom']);
  return json({rounds:rounds.filter(r=>r.issueDate===date).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,4)});
 }
 return json(await state(date));
}catch(e){return webError(e);}}
export async function POST(req:Request){try{
 editorOrigin(req);if(!validSetupAuthorization(req.headers.get('authorization')))await requireEditor();
 const input=schema.parse(await requestBody(req)),store=documentStore();
 if(input.action==='inspect')return json(await state(input.issueDate));
 if(input.action==='settings')return json({settings:await saveNewsSettings(store,input.settings)});
 if(input.action==='refresh')return json({round:newsRoundView(await refreshNewsRound(store,input.issueDate,input.id,{compact:true}))});
 if(input.action==='preview')return json({round:newsRoundView(await refreshNewsRound(store,input.issueDate,input.id,{preview:true,compact:true}))});
 if(input.action==='select')return json({plan:await selectNews(store,input.issueDate,input.roundId,input.ids,input.by)});
 if(input.action==='replace')return json({plan:await replaceNewsStory(store,input.issueDate,input.roundId,input.id,input.reason)});
 if(input.action==='schedule')return json({runId:await startDaily(store,input.issueDate)});
 await selectNews(store,input.issueDate,input.roundId,input.ids);
 const job=await createWebJob(store,input.id,{kind:'news',learningVersion:'quiz-v1',issueDate:input.issueDate,roundId:input.roundId,sourceIds:input.ids,direction:input.direction,imageGeneration:true,autoSelect:false});
 await changeDocument<NewsPlan>(store,newsPlanKey(input.issueDate),()=>emptyNewsPlan(input.issueDate),p=>{p.jobId=job.id;p.updatedAt=new Date().toISOString();});
 const runId=await startEdition(store,job.id);return json({id:job.id,runId},201);
}catch(e){return webError(e);}}
