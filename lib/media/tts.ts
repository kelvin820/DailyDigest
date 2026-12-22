import {randomUUID} from 'node:crypto';
import type {Edition} from '../../config/editions';
import {taipeiDate} from '../content/metrics';
import {hash} from '../pipeline/state.mjs';
import {changeDocument,serviceDatabase,WEB_PREFIX,type DocumentStore} from '../editorial/web-store';
import {googleImageKey} from '../providers/image-config';
import {generateGoogleSpeech,GOOGLE_TTS_MODELS,GoogleApiError,type GoogleTtsModel} from '../providers/google';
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

const EDITION_TTS_CONFIG:Record<Edition,{voice:string;style:string}>={
 elementary:{voice:'Kore',style:'warm, clear, unhurried American English for elementary school learners'},
 junior:{voice:'Kore',style:'clear, engaging, steady American English newsreader tone for middle school learners'},
 senior:{voice:'Puck',style:'articulate, natural American English radio news anchor tone'},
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
 return hash({contract:'reader-audio-v1',edition,headline:article.headline,bodyParagraphs:article.bodyParagraphs});
}

export const articleAudioKey=(contentHash:string)=>WEB_PREFIX+'reader-audio:v1:'+contentHash;

export async function ensureArticleAudio(
 store:DocumentStore,
 article:Pick<ArticleView,'headline'|'bodyParagraphs'>,
 edition:Edition,
 options:{
  apiKey?:string;
  models?:GoogleTtsModel[];
  now?:number;
  dailyCap?:number;
  synthesize?:typeof generateGoogleSpeech;
  upload?:(path:string,bytes:Buffer,contentType:string)=>Promise<void>;
 }={},
){
 const contentHash=articleAudioHash(article,edition);
 const key=articleAudioKey(contentHash);
 const now=options.now??Date.now();
 const owner=randomUUID();
 let entry=await store.get<AudioReceipt>(key);
 if(entry?.status==='ready'&&entry.path){
  return {status:'ready' as const,path:entry.path,contentType:entry.contentType||'audio/wav',model:entry.model||GOOGLE_TTS_MODELS[0],bytes:undefined as Buffer|undefined};
 }
 if(entry?.status==='pending'){
  if(now-entry.startedAt<90_000)return {status:'pending' as const};
  throw Error('AUDIO_UNAVAILABLE');
 }
 if(entry&&(entry.attempts>=2||now-entry.startedAt<300_000))throw Error('AUDIO_UNAVAILABLE');
 const apiKey=options.apiKey??googleImageKey();
 if(!apiKey)throw Error('AUDIO_UNAVAILABLE');
 const claim:AudioReceipt={version:(entry?.version??0)+1,status:'pending',owner,startedAt:now,attempts:(entry?.attempts??0)+1};
 const won=entry?await store.compare(key,entry.version,claim):await store.create(key,claim);
 if(!won)return {status:'pending' as const};
 entry=claim;
 try{
  const day=taipeiDate(new Date(now)),cap=options.dailyCap??(Number(process.env.MAX_TTS_CALLS_PER_DAY)||24);
  await changeDocument(store,WEB_PREFIX+'reader-audio-limit:'+day,()=>({version:0,calls:0}),v=>{
   if(v.calls>=cap)throw Error('AUDIO_LIMIT_REACHED');
   v.calls++;
  });
  const models=options.models??ttsModelsFromEnv();
  const synth=options.synthesize??generateGoogleSpeech;
  const preset=EDITION_TTS_CONFIG[edition];
  const text=articleAudioText(article);
  let generated:Awaited<ReturnType<typeof generateGoogleSpeech>>|undefined;
  let lastError:unknown=null;
  for(const model of models){
   try{
    generated=await synth(apiKey,model,{text,voice:preset.voice,style:preset.style});
    lastError=null;
    break;
   }catch(err){
    lastError=err;
    if(!(err instanceof GoogleApiError&&err.diagnostic.httpStatus===404))break;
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
