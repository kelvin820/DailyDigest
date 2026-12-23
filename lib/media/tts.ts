import {randomUUID} from 'node:crypto';
import type {Edition} from '../../config/editions';
import {taipeiDate} from '../content/metrics';
import {hash} from '../pipeline/state.mjs';
import {changeDocument,serviceDatabase,WEB_PREFIX,type DocumentStore} from '../editorial/web-store';
import {googleImageKey} from '../providers/image-config';
import {generateGoogleSpeech,GOOGLE_TTS_MODELS,GoogleApiError,type GoogleTtsModel} from '../providers/google';
import {dedicatedGoogleCloudTtsKey,generateGoogleCloudSpeech,type GoogleCloudTtsVoice} from '../providers/google-cloud-tts';
import type {ArticleView} from '../schemas/edition';

export type AudioReceipt={
 version:number;
 status:'pending'|'ready'|'failed';
 owner:string;
 startedAt:number;
 attempts:number;
 path?:string;
 contentType?:string;
 model?:string;
 voice?:string;
};

export const EDITION_TTS_CONFIG:Record<Edition,{cloudVoice:GoogleCloudTtsVoice;speakingRate:number;geminiVoice:string;style:string}>={
 elementary:{
  cloudVoice:'en-US-Chirp3-HD-Aoede',
  speakingRate:0.9,
  geminiVoice:'Aoede',
  style:'warm, gentle, clear, unhurried American English for elementary school learners',
 },
 junior:{
  cloudVoice:'en-US-Chirp3-HD-Kore',
  speakingRate:0.96,
  geminiVoice:'Kore',
  style:'clear, engaging, steady American English newsreader tone for middle school learners',
 },
 senior:{
  cloudVoice:'en-US-Chirp3-HD-Puck',
  speakingRate:1.0,
  geminiVoice:'Puck',
  style:'articulate, natural American English radio news anchor tone',
 },
};

export function ttsModelsFromEnv(env:Record<string,string|undefined>=process.env):GoogleTtsModel[]{
 const configured=env.GEMINI_TTS_MODEL?.trim();
 if(configured&&(GOOGLE_TTS_MODELS as readonly string[]).includes(configured)){
  const primary=configured as GoogleTtsModel;
  return [primary,...GOOGLE_TTS_MODELS.filter(m=>m!==primary)];
 }
 return [...GOOGLE_TTS_MODELS];
}

export function articleAudioText(article:Pick<ArticleView,'headline'|'bodyParagraphs'>){
 return `${article.headline.trim()}.\n\n${article.bodyParagraphs.map(p=>p.trim()).join('\n\n')}`.trim();
}

export function articleAudioHash(article:Pick<ArticleView,'headline'|'bodyParagraphs'>,edition:Edition){
 const preset=EDITION_TTS_CONFIG[edition];
 return hash({
  contract:'reader-audio-v2',
  edition,
  voice:preset.cloudVoice,
  rate:preset.speakingRate,
  headline:article.headline,
  bodyParagraphs:article.bodyParagraphs,
 });
}

export const articleAudioKey=(contentHash:string)=>WEB_PREFIX+'reader-audio:v2:'+contentHash;

export async function ensureArticleAudio(
 store:DocumentStore,
 article:Pick<ArticleView,'headline'|'bodyParagraphs'>,
 edition:Edition,
 options:{
  apiKey?:string;
  cloudApiKey?:string;
  models?:GoogleTtsModel[];
  now?:number;
  dailyCap?:number;
  synthesize?:typeof generateGoogleSpeech;
  cloudSynthesize?:typeof generateGoogleCloudSpeech;
  upload?:(path:string,bytes:Buffer,contentType:string)=>Promise<void>;
 }={},
){
 const contentHash=articleAudioHash(article,edition);
 const key=articleAudioKey(contentHash);
 const now=options.now??Date.now();
 const owner=randomUUID();
 let entry=await store.get<AudioReceipt>(key);
 if(entry?.status==='ready'&&entry.path){
  return {status:'ready' as const,path:entry.path,contentType:entry.contentType||'audio/mpeg',model:entry.model||'google-cloud-tts',bytes:undefined as Buffer|undefined};
 }
 if(entry?.status==='pending'){
  if(now-entry.startedAt<90_000)return {status:'pending' as const};
  throw Error('AUDIO_UNAVAILABLE');
 }
 if(entry&&(entry.attempts>=2||now-entry.startedAt<300_000))throw Error('AUDIO_UNAVAILABLE');
 const cloudKey=options.synthesize?'':(options.cloudApiKey??dedicatedGoogleCloudTtsKey());
 const geminiKey=options.apiKey??googleImageKey();
 if(!cloudKey&&!geminiKey)throw Error('AUDIO_UNAVAILABLE');
 const claim:AudioReceipt={version:(entry?.version??0)+1,status:'pending',owner,startedAt:now,attempts:(entry?.attempts??0)+1};
 const won=entry?await store.compare(key,entry.version,claim):await store.create(key,claim);
 if(!won)return {status:'pending' as const};
 entry=claim;
 try{
  const day=taipeiDate(new Date(now)),cap=options.dailyCap??(Number(process.env.MAX_TTS_CALLS_PER_DAY)||60);
  await changeDocument(store,WEB_PREFIX+'reader-audio-limit:'+day,()=>({version:0,calls:0}),v=>{
   if(v.calls>=cap)throw Error('AUDIO_LIMIT_REACHED');
   v.calls++;
  });
  const preset=EDITION_TTS_CONFIG[edition];
  const text=articleAudioText(article);
  let generated:{bytes:Buffer;contentType:string;model:string;voice:string}|undefined;
  let lastError:unknown=null;

  if(cloudKey){
   try{
    const cloudSynth=options.cloudSynthesize??generateGoogleCloudSpeech;
    const out=await cloudSynth(cloudKey,{text,voice:preset.cloudVoice,speakingRate:preset.speakingRate});
    generated={bytes:out.bytes,contentType:out.contentType,model:out.model,voice:out.voice};
   }catch(err){
    lastError=err;
    console.warn('google_cloud_tts_fallback',{code:err instanceof Error&&/^[A-Z0-9_]+$/.test(err.message)?err.message:'GCP_TTS_FAILED'});
   }
  }

  if(!generated&&geminiKey){
   const models=options.models??ttsModelsFromEnv();
   const synth=options.synthesize??generateGoogleSpeech;
   for(const model of models){
    try{
     generated=await synth(geminiKey,model,{text,voice:preset.geminiVoice,style:preset.style});
     lastError=null;
     break;
    }catch(err){
     lastError=err;
     if(!(err instanceof GoogleApiError&&err.diagnostic.httpStatus===404))break;
    }
   }
  }

  if(!generated)throw lastError??Error('AUDIO_GENERATION_FAILED');
  const ext=generated.contentType==='audio/mpeg'?'mp3':'wav';
  const path=`web-audio/${contentHash}.${ext}`;
  if(options.upload){
   await options.upload(path,generated.bytes,generated.contentType);
  }else{
   const {error}=await serviceDatabase().storage.from('issue-files').upload(path,generated.bytes,{contentType:generated.contentType,upsert:true});
   if(error)throw Error('AUDIO_STORAGE_FAILED');
  }
  const saved=await store.compare(key,entry.version,{...entry,version:entry.version+1,status:'ready',path,contentType:generated.contentType,model:generated.model,voice:generated.voice});
  if(!saved)throw Error('AUDIO_SAVE_FAILED');
  return {status:'ready' as const,path,contentType:generated.contentType,model:generated.model,bytes:generated.bytes};
 }catch(error){
  await store.compare(key,entry.version,{...entry,version:entry.version+1,status:'failed'});
  console.warn('reader_audio_failed',{code:error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'AUDIO_FAILED'});
  throw Error('AUDIO_UNAVAILABLE');
 }
}

export async function warmEditionAudio(
 store:DocumentStore,
 edition:Edition,
 articles:readonly Pick<ArticleView,'headline'|'bodyParagraphs'>[],
 options:Parameters<typeof ensureArticleAudio>[3]={},
){
 const results=await Promise.allSettled(articles.map(article=>ensureArticleAudio(store,article,edition,options)));
 const ready=results.filter(r=>r.status==='fulfilled'&&r.value.status==='ready').length;
 return {ready,total:articles.length};
}
