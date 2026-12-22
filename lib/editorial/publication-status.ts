import {getNewsSettings,scheduleTimes,newsPlanKey,type NewsPlan} from './news-config';
import {releaseKey,jobKey,canPublishWebJob} from './web-jobs';
import type {DocumentStore} from './web-store';
import type {WebRelease,WebJob} from './web-types';
import {isPublicationDate,nextPublicationDate,preparationLeadDays} from '../../config/publication-cadence.mjs';

export type PublicPublicationStatus={date:string;status:string;deadline:string;nextIssueDate?:string;errorCode?:string;publishedAt?:string;onTime?:boolean;pdfStatus?:'pending'|'ready'|'failed';availablePdfs?:{edition:string;mode:string}[];counts?:{articles:number;images:number;questions:number;pdfs:number;twoPagePdfs:number}};
// Return infrastructure codes only, never raw error messages, prompts or URLs.
export function publicationErrorCode(message?:string|null){return message?.match(/\bMODEL_HTTP_[1-5]\d{2}\b/)?.[0]??(['PUBLICATION_NOT_SCHEDULED','LLM_NOT_CONFIGURED','STOCK_PREPARATION_FAILED','NEWS_POOL_TOO_SMALL','MODEL_RATE_LIMITED','MODEL_TIMEOUT_OR_NETWORK'].includes(message??'')?message!:undefined);}
export async function publicationStatus(store:DocumentStore,date:string,now=Date.now()):Promise<PublicPublicationStatus>{
 const [release,settings]=await Promise.all([store.get<WebRelease>(releaseKey(date)),getNewsSettings(store)]);
 const times=scheduleTimes(date,settings.publishTime,settings.selectionTime),deadline=Date.parse(times.publishAt);
 if(!release){
  if(!isPublicationDate(date)){const nextIssueDate=nextPublicationDate(date);return {date,status:'not_scheduled',nextIssueDate,deadline:scheduleTimes(nextIssueDate,settings.publishTime,settings.selectionTime).publishAt};}
  const plan=await store.get<NewsPlan>(newsPlanKey(date),['jobId','error']);
  const job=plan?.jobId?await store.get<WebJob>(jobKey(plan.jobId),['status','error','input','editions','pdfs','reviews','activeStep','drafts','facts','learningVersion','quizzes','quizRequest','quizLockedAt']):null;
  const ready=job?.editions?.length===3&&canPublishWebJob(job);
  const errorCode=publicationErrorCode(job?.error??plan?.error);
  return {date,status:!settings.autoEnabled?'disabled':now>=deadline?'delayed':job?.status==='needs_attention'?'action_required':ready?'ready':now>=Date.parse(times.prepareAt)-preparationLeadDays(date)*86400000-150*60000?'preparing':'not_due',deadline:times.publishAt,...(errorCode?{errorCode}:{})};
 }
 const articles=release.editions.flatMap(e=>e.articles),quizzes=Object.values(release.quizzes??{});
 return {date,status:'published',pdfStatus:release.pdfStatus??'ready',availablePdfs:release.pdfs.map(p=>({edition:p.edition,mode:p.mode})),deadline:times.publishAt,publishedAt:release.releasedAt,onTime:Date.parse(release.releasedAt)<=deadline,
  counts:{articles:articles.length,images:articles.filter(a=>a.image.kind==='generated_illustration').length,questions:quizzes.reduce((n,q)=>n+q.questions.length,0),pdfs:release.pdfs.length,twoPagePdfs:release.pdfs.filter(p=>p.pages===2).length}};
}
