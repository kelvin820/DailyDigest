import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {json} from '../../../lib/api';
import {documentStore,serviceDatabase,WEB_PREFIX} from '../../../lib/editorial/web-store';
import {TTS_DEMO_SAMPLES,TTS_DEMO_VOICES,ttsDemoSampleText} from '../../../lib/media/tts-demo';
import {generateGoogleSpeech} from '../../../lib/providers/google';
import {generateGoogleCloudSpeech,GoogleCloudTtsError,googleCloudTtsKey} from '../../../lib/providers/google-cloud-tts';
import {googleImageKey} from '../../../lib/providers/image-config';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

type DemoAudioReceipt={
 version:number;
 status:'pending'|'ready'|'failed';
 owner:string;
 startedAt:number;
 path?:string;
 contentType?:string;
 model?:string;
 voice?:string;
 latencyMs?:number;
 byteLength?:number;
};

const querySchema=z.object({
 sample:z.enum(['elementary','senior']),
 voice:z.enum(['chirp3-kore','chirp3-puck','chirp3-aoede','neural2-f','gemini-kore']),
}).strict();

export async function GET(request:Request){
 const url=new URL(request.url);
 const parsed=querySchema.safeParse({
  sample:url.searchParams.get('sample'),
  voice:url.searchParams.get('voice'),
 });
 if(!parsed.success)return json({error:'INVALID_DEMO_QUERY'},400);

 const sample=TTS_DEMO_SAMPLES.find(s=>s.id===parsed.data.sample)!;
 const voice=TTS_DEMO_VOICES.find(v=>v.id===parsed.data.voice)!;
 const store=documentStore();
 const key=`${WEB_PREFIX}tts-demo:v1:${sample.id}:${voice.id}`;
 const now=Date.now();

 const existing=await store.get<DemoAudioReceipt>(key);
 if(existing?.status==='ready'&&existing.path){
  const {data,error}=await serviceDatabase().storage.from('issue-files').download(existing.path);
  if(!error&&data){
   return new Response(data,{
    headers:{
     'Content-Type':existing.contentType||'audio/mpeg',
     'Cache-Control':'public, max-age=86400',
     'X-DayDay-Audio-Model':existing.model||voice.provider,
     'X-DayDay-Audio-Latency-Ms':String(existing.latencyMs??0),
     'X-DayDay-Audio-Bytes':String(existing.byteLength??0),
     'X-DayDay-Audio-Cache':'hit',
    },
   });
  }
 }
 if(existing?.status==='pending'&&now-existing.startedAt<60_000){
  return new Response(JSON.stringify({status:'pending'}),{status:202,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 }

 const owner=randomUUID();
 const claim:DemoAudioReceipt={version:(existing?.version??0)+1,status:'pending',owner,startedAt:now};
 const won=existing?await store.compare(key,existing.version,claim):await store.create(key,claim);
 if(!won){
  return new Response(JSON.stringify({status:'pending'}),{status:202,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 }

 try{
  const text=ttsDemoSampleText(sample);
  const started=Date.now();
  let bytes:Buffer,contentType:string,model:string,voiceName:string;

  if(voice.provider==='google-cloud'){
   const apiKey=googleCloudTtsKey();
   if(!apiKey)return json({error:'GCP_TTS_KEY_MISSING'},503);
   const rate=sample.id==='elementary'?voice.elementaryRate:voice.seniorRate;
   const result=await generateGoogleCloudSpeech(apiKey,{text,voice:voice.cloudVoice!,speakingRate:rate});
   bytes=result.bytes;
   contentType=result.contentType;
   model=result.model;
   voiceName=result.voice;
  }else{
   const apiKey=googleImageKey();
   if(!apiKey)return json({error:'AUDIO_UNAVAILABLE'},503);
   const style=sample.id==='elementary'
    ?'warm, clear, unhurried American English for elementary school learners'
    :'articulate, natural American English radio news anchor tone';
   const result=await generateGoogleSpeech(apiKey,'gemini-3.8-flash-lite-tts',{text,voice:voice.geminiVoice||'Kore',style});
   bytes=result.bytes;
   contentType=result.contentType;
   model=result.model;
   voiceName=result.voice;
  }

  const latencyMs=Date.now()-started;
  const ext=contentType==='audio/mpeg'?'mp3':'wav';
  const path=`web-audio/tts-demo-v1/${sample.id}-${voice.id}.${ext}`;
  const {error:uploadError}=await serviceDatabase().storage.from('issue-files').upload(path,bytes,{contentType,upsert:true});
  if(uploadError)throw Error('AUDIO_STORAGE_FAILED');

  await store.compare(key,claim.version,{
   ...claim,
   version:claim.version+1,
   status:'ready',
   path,
   contentType,
   model,
   voice:voiceName,
   latencyMs,
   byteLength:bytes.length,
  });

  return new Response(new Uint8Array(bytes),{
   headers:{
    'Content-Type':contentType,
    'Cache-Control':'public, max-age=86400',
    'X-DayDay-Audio-Model':model,
    'X-DayDay-Audio-Latency-Ms':String(latencyMs),
    'X-DayDay-Audio-Bytes':String(bytes.length),
    'X-DayDay-Audio-Cache':'miss',
   },
  });
 }catch(error){
  await store.compare(key,claim.version,{...claim,version:claim.version+1,status:'failed'});
  if(error instanceof GoogleCloudTtsError){
   return new Response(JSON.stringify({error:error.message}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
  }
  console.warn('tts_demo_failed',{code:error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'AUDIO_FAILED'});
  return new Response(JSON.stringify({error:'AUDIO_UNAVAILABLE'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 }
}
