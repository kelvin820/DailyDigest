export const GOOGLE_CLOUD_TTS_VOICES=[
 'en-US-Chirp3-HD-Kore',
 'en-US-Chirp3-HD-Puck',
 'en-US-Chirp3-HD-Aoede',
 'en-US-Chirp3-HD-Leda',
 'en-US-Chirp3-HD-Fenrir',
 'en-US-Chirp3-HD-Charon',
 'en-US-Neural2-F',
 'en-US-Neural2-D',
 'en-US-Neural2-J',
] as const;

export type GoogleCloudTtsVoice=typeof GOOGLE_CLOUD_TTS_VOICES[number];

export type GoogleCloudTtsDiagnostic={
 httpStatus:number;
 apiStatus:string|null;
 serviceDisabled:boolean;
 keyBlocked:boolean;
 quotaExceeded:boolean;
};

export class GoogleCloudTtsError extends Error{
 constructor(code:string,readonly diagnostic:GoogleCloudTtsDiagnostic){
  super(code);
 }
}

const usable=(value?:string)=>!!value?.trim()&&value.trim()!=='[SENSITIVE]';

export function dedicatedGoogleCloudTtsKey(env:Record<string,string|undefined>=process.env){
 const dedicated=env.GOOGLE_CLOUD_TTS_API_KEY?.trim()||'';
 return usable(dedicated)?dedicated:'';
}

export function googleCloudTtsKey(env:Record<string,string|undefined>=process.env){
 const dedicated=dedicatedGoogleCloudTtsKey(env);
 if(dedicated)return dedicated;
 const fallback=env.GEMINI_API_KEY?.trim()||env.GOOGLE_API_KEY?.trim()||'';
 return usable(fallback)?fallback:'';
}

export async function generateGoogleCloudSpeech(
 key:string,
 input:{text:string;voice:GoogleCloudTtsVoice;speakingRate?:number;languageCode?:string},
 fetcher:typeof fetch=fetch,
){
 if(!usable(key))throw Error('GCP_TTS_KEY_MISSING');
 if(!GOOGLE_CLOUD_TTS_VOICES.includes(input.voice))throw Error('GCP_TTS_VOICE_NOT_ALLOWED');
 const text=input.text.trim();
 if(!text||text.length>4500)throw Error('GCP_TTS_TEXT_INVALID');
 const rate=typeof input.speakingRate==='number'&&Number.isFinite(input.speakingRate)
  ?Math.min(2,Math.max(0.25,Number(input.speakingRate.toFixed(2))))
  :1;
 const languageCode=input.languageCode?.trim()||'en-US';

 const response=await fetcher('https://texttospeech.googleapis.com/v1/text:synthesize',{
  method:'POST',
  redirect:'error',
  signal:AbortSignal.timeout(30_000),
  headers:{
   'X-Goog-Api-Key':key,
   'Content-Type':'application/json; charset=utf-8',
  },
  body:JSON.stringify({
   input:{text},
   voice:{languageCode,name:input.voice},
   audioConfig:{
    audioEncoding:'MP3',
    ...(rate!==1?{speakingRate:rate}:{}),
   },
  }),
 });

 const max=response.ok?12_000_000:64_000;
 if(!response.body||Number(response.headers.get('content-length'))>max){
  await response.body?.cancel();
  throw Error('GCP_TTS_RESPONSE_TOO_LARGE');
 }
 const reader=response.body.getReader(),chunks:Uint8Array[]=[];
 let size=0;
 try{
  while(true){
   const part=await reader.read();
   if(part.done)break;
   size+=part.value.length;
   if(size>max){await reader.cancel();throw Error('GCP_TTS_RESPONSE_TOO_LARGE');}
   chunks.push(part.value);
  }
 }finally{
  reader.releaseLock();
 }

 let raw:{audioContent?:unknown;error?:{status?:string;message?:string;details?:Array<{reason?:string}>}};
 try{
  raw=JSON.parse(Buffer.concat(chunks).toString('utf8'));
 }catch{
  throw Error(response.ok?'GCP_TTS_RESPONSE_INVALID':'GCP_TTS_HTTP_'+response.status);
 }

 if(!response.ok){
  const reasons=(raw.error?.details||[]).map(d=>d.reason||'');
  const message=raw.error?.message||'';
  const serviceDisabled=reasons.includes('SERVICE_DISABLED')||/has not been used in project|is disabled/i.test(message);
  const keyBlocked=reasons.includes('API_KEY_SERVICE_BLOCKED')||reasons.includes('API_KEY_INVALID')||/API key not valid|blocked/i.test(message);
  const quotaExceeded=response.status===429||raw.error?.status==='RESOURCE_EXHAUSTED';
  const code=serviceDisabled
   ?'GCP_TTS_SERVICE_DISABLED'
   :keyBlocked
    ?'GCP_TTS_KEY_BLOCKED'
    :quotaExceeded
     ?'GCP_TTS_QUOTA_EXCEEDED'
     :'GCP_TTS_HTTP_'+response.status;
  throw new GoogleCloudTtsError(code,{
   httpStatus:response.status,
   apiStatus:typeof raw.error?.status==='string'?raw.error.status:null,
   serviceDisabled,
   keyBlocked,
   quotaExceeded,
  });
 }

 const encoded=raw.audioContent;
 if(typeof encoded!=='string'||!encoded.length||encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)){
  throw Error('GCP_TTS_AUDIO_INVALID');
 }
 const bytes=Buffer.from(encoded,'base64');
 if(!bytes.length||bytes.length>10_000_000)throw Error('GCP_TTS_AUDIO_SIZE_LIMIT');
 return {
  bytes,
  contentType:'audio/mpeg' as const,
  model:'google-cloud-tts' as const,
  voice:input.voice,
  speakingRate:rate,
 };
}
