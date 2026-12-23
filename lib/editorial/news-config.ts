import {z} from 'zod';
import {changeDocument,WEB_PREFIX,type DocumentStore} from './web-store';

export const newsTopics={world:'國際與人物',culture:'文化、歷史與生活',nature:'動物與環境',technology:'科技與遊戲',science:'科學與有趣發現',business:'商業與日常經濟'} as const;
export type NewsCategory=keyof typeof newsTopics;
// RSS is a discovery index. Article text is read transiently to extract facts;
// it is never mirrored, translated wholesale or stored as a full-text archive.
export const newsSources=[
 {id:'bbc-world',name:'BBC · 國際與生活',publisher:'BBC',feed:'https://feeds.bbci.co.uk/news/world/rss.xml',feedDomains:['feeds.bbci.co.uk'],domains:['www.bbc.com','www.bbc.co.uk','bbc.com','bbc.co.uk'],categories:['world','culture'],terms:'https://www.bbc.co.uk/usingthebbc/terms/',mode:'facts'},
 {id:'bbc-tech',name:'BBC · 科技',publisher:'BBC',feed:'https://feeds.bbci.co.uk/news/technology/rss.xml',feedDomains:['feeds.bbci.co.uk'],domains:['www.bbc.com','www.bbc.co.uk','bbc.com','bbc.co.uk'],categories:['technology'],terms:'https://www.bbc.co.uk/usingthebbc/terms/',mode:'facts'},
 {id:'guardian-life',name:'The Guardian · 文化與生活',publisher:'The Guardian',feed:'https://www.theguardian.com/lifeandstyle/rss',feedDomains:['www.theguardian.com'],domains:['www.theguardian.com'],categories:['culture','business'],terms:'https://www.theguardian.com/help/feeds',mode:'facts'},
 {id:'guardian-tech',name:'The Guardian · 科技與遊戲',publisher:'The Guardian',feed:'https://www.theguardian.com/technology/rss',feedDomains:['www.theguardian.com'],domains:['www.theguardian.com'],categories:['technology','business'],terms:'https://www.theguardian.com/help/feeds',mode:'facts'},
 {id:'guardian-world',name:'The Guardian · 國際與人物',publisher:'The Guardian',feed:'https://www.theguardian.com/world/rss',feedDomains:['www.theguardian.com'],domains:['www.theguardian.com'],categories:['world'],terms:'https://www.theguardian.com/help/feeds',mode:'facts'},
 {id:'guardian-culture',name:'The Guardian · 文化與藝術',publisher:'The Guardian',feed:'https://www.theguardian.com/culture/rss',feedDomains:['www.theguardian.com'],domains:['www.theguardian.com'],categories:['culture'],terms:'https://www.theguardian.com/help/feeds',mode:'facts'},
 {id:'guardian-discovery',name:'The Guardian · 科學與環境',publisher:'The Guardian',feed:'https://www.theguardian.com/science/rss',feedDomains:['www.theguardian.com'],domains:['www.theguardian.com'],categories:['science','nature'],terms:'https://www.theguardian.com/help/feeds',mode:'facts'},
 {id:'smithsonian',name:'Smithsonian · 有趣故事與發現',publisher:'Smithsonian Magazine',feed:'https://www.smithsonianmag.com/rss/smart-news/',feedDomains:['www.smithsonianmag.com'],domains:['www.smithsonianmag.com'],categories:['culture','nature','science'],terms:'https://www.smithsonianmag.com/rss/',mode:'facts'},
 {id:'global-voices',name:'Global Voices · 世界人物與文化',publisher:'Global Voices',feed:'https://globalvoices.org/feed/',feedDomains:['globalvoices.org'],domains:['globalvoices.org'],categories:['world','culture'],terms:'https://globalvoices.org/about/global-voices-attribution-policy/',mode:'cc-by'},
 {id:'nasa',name:'NASA · 太空（選用）',publisher:'NASA',feed:'https://www.nasa.gov/feed/',feedDomains:['www.nasa.gov'],domains:['www.nasa.gov','science.nasa.gov'],categories:['science'],terms:'https://www.nasa.gov/nasa-brand-center/images-and-media/',mode:'facts'},
 {id:'science-explores',name:'Science News Explores · 好奇與發現',publisher:'Science News Explores',feed:'https://www.snexplores.org/feed',feedDomains:['www.snexplores.org'],domains:['www.snexplores.org'],categories:['science','nature','technology'],terms:'https://www.snexplores.org/',mode:'facts'},
 {id:'science-news',name:'Science News · 科學新訊',publisher:'Science News',feed:'https://www.sciencenews.org/feed',feedDomains:['www.sciencenews.org'],domains:['www.sciencenews.org'],categories:['science','nature'],terms:'https://www.sciencenews.org/',mode:'facts'},
 {id:'mongabay',name:'Mongabay · 動物與自然',publisher:'Mongabay',feed:'https://news.mongabay.com/feed/',feedDomains:['news.mongabay.com'],domains:['news.mongabay.com'],categories:['nature','science'],terms:'https://news.mongabay.com/faq/',mode:'facts'},
 {id:'bbc-headlines',name:'BBC · 國際頭條',publisher:'BBC',feed:'https://feeds.bbci.co.uk/news/rss.xml',feedDomains:['feeds.bbci.co.uk'],domains:['www.bbc.com','www.bbc.co.uk','bbc.com','bbc.co.uk'],categories:['world'],headlineDesk:'world',terms:'https://www.bbc.co.uk/usingthebbc/terms/',mode:'facts'},
 {id:'bbc-business',name:'BBC · 全球財經大事',publisher:'BBC',feed:'https://feeds.bbci.co.uk/news/business/rss.xml',feedDomains:['feeds.bbci.co.uk'],domains:['www.bbc.com','www.bbc.co.uk','bbc.com','bbc.co.uk'],categories:['business','technology'],headlineDesk:'business',terms:'https://www.bbc.co.uk/usingthebbc/terms/',mode:'facts'},
 {id:'guardian-business',name:'The Guardian · 財經大事',publisher:'The Guardian',feed:'https://www.theguardian.com/business/rss',feedDomains:['www.theguardian.com'],domains:['www.theguardian.com'],categories:['business'],headlineDesk:'business',terms:'https://www.theguardian.com/help/feeds',mode:'facts'},
 {id:'focus-taiwan',name:'Focus Taiwan · 台灣新聞（中央社英文）',publisher:'Focus Taiwan',feed:'https://feeds.feedburner.com/rsscna/engnews/',feedDomains:['feeds.feedburner.com'],domains:['focustaiwan.tw','www.focustaiwan.tw'],categories:['world','culture','business'],headlineDesk:'taiwan',terms:'https://focustaiwan.tw/',mode:'facts'},
 {id:'taipei-times',name:'Taipei Times · 台灣新聞（台北時報英文）',publisher:'Taipei Times',feed:'https://www.taipeitimes.com/xml/index.rss',feedDomains:['www.taipeitimes.com'],domains:['www.taipeitimes.com','taipeitimes.com'],categories:['world','business','culture'],headlineDesk:'taiwan',terms:'https://www.taipeitimes.com/',mode:'facts'},
] as const;
export type NewsSource=typeof newsSources[number];
export const newsSettingsSchema=z.object({sourceIds:z.array(z.string()).min(1).max(newsSources.length).refine(a=>new Set(a).size===a.length&&a.every(id=>newsSources.some(s=>s.id===id))),topicIds:z.array(z.enum(['world','culture','nature','technology','science','business'])).min(1).max(6).refine(a=>new Set(a).size===a.length),autoEnabled:z.boolean(),publishTime:z.string().regex(/^(0[2-9]|1\d|2[0-3]):[0-5]\d$/),selectionTime:z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/).optional(),direction:z.string().trim().max(1200)}).strict().refine(s=>!s.selectionTime||s.selectionTime<s.publishTime,{message:'Selection must precede publication',path:['selectionTime']});
export type NewsSettings=z.infer<typeof newsSettingsSchema>;
export const defaultNewsSettings:NewsSettings={sourceIds:newsSources.filter(s=>s.id!=='nasa').map(s=>s.id),topicIds:Object.keys(newsTopics) as NewsCategory[],autoEnabled:true,selectionTime:'06:00',publishTime:'08:00',direction:'以台灣相關頭條新聞為主，融合海外重大新聞、新奇科技與科學生活趣聞；與台灣無關的外國國內政治爭議降低優先順序，避免整期都是機構公告。'};
export const newsSettingsKey=WEB_PREFIX+'news:settings';
export async function getNewsSettings(store:DocumentStore){
 const row=await store.get<{version:number;settings:NewsSettings}>(newsSettingsKey);if(!row)return structuredClone(defaultNewsSettings);
 const settings=newsSettingsSchema.parse(row.settings),legacy=['bbc-world','bbc-tech','guardian-life','guardian-tech','guardian-world','guardian-culture','guardian-discovery','smithsonian','global-voices'];
 // Upgrade only the previous untouched default pools. Preserve every custom subset.
 const withScience=[...legacy,'science-explores','science-news','mongabay'];
 const withFocusTaiwan=[...withScience,'bbc-headlines','bbc-business','guardian-business','focus-taiwan'];
 const previousPools=[legacy,withScience,withFocusTaiwan];
 if(previousPools.some(pool=>settings.sourceIds.length===pool.length&&pool.every(id=>settings.sourceIds.includes(id))))settings.sourceIds=[...defaultNewsSettings.sourceIds];
 return settings;
}
export async function saveNewsSettings(store:DocumentStore,raw:unknown){const settings=newsSettingsSchema.parse(raw);await changeDocument(store,newsSettingsKey,()=>({version:0,settings}),v=>{v.settings=settings;});return settings;}
export type NewsCandidate={id:string;sourceId:string;publisher:string;title:string;url:string;publishedAt:string;excerpt:string;category:NewsCategory;headline?:{desk:'world'|'business'|'taiwan';rank:number};attention?:import('./news-attention').NewsAttention;titleZh?:string;summaryZh?:string;whyZh?:string;eventKey?:string;score?:number;referenceDate?:string;angle?:import('./news-selection').StoryAngle};
export type NewsRound={version:number;id:string;purpose?:'publication'|'preview'|'verification';issueDate:string;createdAt:string;settings:NewsSettings;status:'collecting'|'ready'|'failed';candidates:NewsCandidate[];recommendedIds:string[];failures:{source:string;code:string}[];usage:{calls:number;inputTokens:number;outputTokens:number};error?:string;invalidReplies?:import('../providers/text').InvalidStructuredReply[];selectionVersion?:'body-mix-v2'|'body-mix-v3';recommendations?:import('./news-selection').RecommendedStory[];warnings?:string[];repairedIds?:string[];assessedCount?:number;rejectedHeadlines?:{id:string;title:string;url:string;reason:string}[];attentionEvents?:(import('./news-attention').NewsAttention&{candidateIds:string[]})[];evidenceChecks?:import('./news-selection').StoryEvidenceCheck[];preselectedIds?:string[];selectionCheckpoint?:{inputHash:string;output:unknown;formatTransformations?:import('../providers/text').FormatTransformation[]};selectionCheckpoints?:{stage:string;inputHash:string;output:unknown;formatTransformations?:import('../providers/text').FormatTransformation[]}[];stage?:string;inputCandidates?:NewsCandidate[];readCandidates?:{id:string;contentHash:string;readAt:string}[];resumedFrom?:string;selectionAudit?:{id:string;selected:boolean;reason:string}[]};
export type NewsPlan={version:number;issueDate:string;roundId:string|null;selectedIds:string[];jobId:string|null;selectedBy:'manual'|'llm'|null;updatedAt:string;runId?:string;workflowAttempt?:number;error?:string|null;lockedAt?:string|null;dismissed?:{id:string;reason:string;at:string}[]};
export const newsRoundKey=(id:string)=>WEB_PREFIX+'news:round:'+z.uuid().parse(id);
export const newsPlanKey=(date:string)=>WEB_PREFIX+'news:plan:'+z.iso.date().parse(date);
export const emptyNewsPlan=(date:string):NewsPlan=>({version:0,issueDate:date,roundId:null,selectedIds:[],jobId:null,selectedBy:null,updatedAt:new Date().toISOString()});
export function scheduleTimes(date:string,time:string,selectionTime?:string){const publish=new Date(date+'T'+time+':00+08:00'),prepare=selectionTime?new Date(date+'T'+selectionTime+':00+08:00'):new Date(publish.valueOf()-3*3600000);if(prepare>=publish)throw Error('INVALID_SCHEDULE');return {publishAt:publish.toISOString(),prepareAt:prepare.toISOString()};}

// Keep source pools and paid model receipts out of routine newsroom polling.
// The authenticated diagnostic endpoint remains available on explicit request.
export function newsRoundView(round:NewsRound|null){
 if(!round)return null;
 const {inputCandidates,selectionCheckpoint,selectionCheckpoints,invalidReplies,evidenceChecks,attentionEvents,...view}=round;
 const rejectedHeadlines=round.rejectedHeadlines??(evidenceChecks??[]).filter(c=>!c.faithful||!c.evidenceSupportsHook||!c.studentSuitable).flatMap(check=>{const source=inputCandidates?.find(c=>c.id===check.id&&c.headline);return source?[{id:source.id,title:source.title,url:source.url,reason:check.reasonZh}]:[];}).slice(0,6);
 return {...view,rejectedHeadlines};
}
