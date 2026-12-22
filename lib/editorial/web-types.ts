import {z} from 'zod';
import {factSchema} from '../schemas/editorial';
import type {EditionView,ArticleView} from '../schemas/edition';
import type {Packet} from '../publications/catalog';
import type {BenchmarkDraft} from './benchmarks';
import {regenerationRequestSchema} from './requests';
import type {NewsCandidate} from './news-config';
import type {LearningQuiz} from '../learning/quiz';

export const webGenerationSchema=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('generate'),learningVersion:z.literal('quiz-v1').optional(),issueDate:z.iso.date(),sourceIds:z.array(z.string().min(1).max(100)).length(4).refine(v=>new Set(v).size===4),direction:z.string().trim().max(1200).default('')}).strict(),
 z.object({kind:z.literal('news'),learningVersion:z.literal('quiz-v1').optional(),issueDate:z.iso.date(),roundId:z.uuid(),sourceIds:z.array(z.string().min(1).max(100)).length(4).refine(v=>new Set(v).size===4),direction:z.string().trim().max(1200).default(''),imageGeneration:z.literal(true).default(true),autoSelect:z.boolean().default(false),campaignId:z.uuid().optional()}).strict(),
 z.object({kind:z.literal('regenerate'),request:regenerationRequestSchema}).strict(),
]);
export type WebGenerationInput=z.infer<typeof webGenerationSchema>;
export type WebFact=z.infer<typeof factSchema>;
export type Checkpoint={status:'success';inputHash:string;output:unknown;outputHash:string};
export type WebPdf={path:string;sha256:string;pages:number;edition:string;mode:'color'|'ink'};
export type WebJob={version:number;id:string;createdAt:string;updatedAt:string;issueDate:string;revision:number;
 learningVersion?:'quiz-v1';quizzes?:Record<string,LearningQuiz>;quizLockedAt?:string;
 quizRepairAttempts?:Record<string,number>;
 quizRequest?:{id:string;edition:'elementary'|'junior'|'senior';storyId:string;index:number;startAttempt:number};
 status:'pending'|'running'|'needs_review'|'needs_attention';kind:'generate'|'regenerate';
 input:WebGenerationInput;facts:WebFact[];model:string;reviewerModel:string;promptHash:string;promptSnapshot?:{writer:string;reviewer:string};imageSnapshots:Record<string,ArticleView['image']>;
 context?:ReturnType<typeof import('./regeneration').resolveRegeneration>;
 checkpoints:Record<string,Checkpoint>;activeStep:string|null;lease:{owner:string;expiresAt:number}|null;
 editions:EditionView[];drafts:BenchmarkDraft[];reviews:Packet['reviews'];pdfs:WebPdf[];
 error:string|null;events:{at:string;message:string}[];usage:{calls:number;inputTokens:number;outputTokens:number};
 intakeCandidates?:NewsCandidate[];execution?:'workflow';workflowRunId?:string;
 imageStates?:Record<string,'running'|'done'|'failed'>;rejectedNewsIds?:string[];
 imageErrors?:Record<string,string>;imageFallbackSlots?:string[];
 imagePromptRecoverySlots?:string[];
 imageBudgetRecoverySlots?:string[];
 imageAttempts?:Record<string,number>;imageRetryAt?:Record<string,number>;waitUntil?:number;
 modelRateLimitCounts?:Record<string,number>;
 modelRecoveryCounts?:Record<string,number>;activeUsageDay?:string;
 modelRecoveryPending?:{step:string;ticket:string;day:string;attempt:number};
 modelRoutes?:Record<string,{provider:'google'|'nvidia';model:string;at:string}>;
 campaignId?:string;
 additionalNewsCandidates?:NewsCandidate[];recoveryRounds?:string[];
 sourceRecoveryVersion?:number;
 storyReplacements?:{at:string;slot:number;from:string;to:string;reason:string;edition:'elementary'|'junior'|'senior';roleFallback:boolean}[];
 storyStock?:{id:string;candidateId:string};
 writingMode?:'story-batch-v1';textProvider?:'google'|'nvidia';
 storyTask?:{parentId:string;storyId:string};storyPrepared?:boolean;storyTasks?:Record<string,string>;
 storyTaskUsage?:Record<string,WebJob['usage']>;
 storyTaskCollection?:string;
 modelAttempts?:{key:string;purpose:string;provider:string;startedAt:string;endedAt?:string;status:'running'|'success'|'failed';responses?:number;error?:string}[];
};
export type WebRelease={pdfStatus?:'pending'|'ready'|'failed';pdfError?:string|null;version:number;jobId:string;fingerprint:string;issueDate:string;createdAt:string;releasedAt:string;approvalMethod:'web_manual'|'scheduled_auto';editions:EditionView[];pdfs:WebPdf[];learningVersion?:'quiz-v1';quizzes?:Record<string,LearningQuiz>};

export type WebJobReview=Pick<WebJob,'id'|'issueDate'|'status'|'usage'|'pdfs'|'error'|'events'|'editions'|'reviews'|'activeStep'|'lease'|'execution'|'imageStates'|'imageErrors'|'learningVersion'|'quizzes'|'quizRequest'|'quizLockedAt'>;
