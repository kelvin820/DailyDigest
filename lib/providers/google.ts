import {CompatibleProvider,type BudgetPort,type GenerationRequest,type InvalidStructuredReply} from './text';

export const GOOGLE_TEXT_MODELS=['gemini-3.8-flash','gemini-3.7-flash','gemini-3.6-flash','gemini-3.5-flash-lite','gemini-3.1-flash-lite','gemini-2.5-flash'] as const;
export const GOOGLE_IMAGE_MODELS=['gemini-nano-banana-2.1','gemini-3.1-flash-image','gemini-3.1-flash-lite-image'] as const;
export const GOOGLE_TTS_MODELS=['gemini-3.8-flash-lite-tts','gemini-3.8-flash-tts'] as const;
export type GoogleImageModel=typeof GOOGLE_IMAGE_MODELS[number];
export type GoogleTtsModel=typeof GOOGLE_TTS_MODELS[number];
export function googleTextRates(model?:string){
  if(model==='gemini-3.1-flash-lite')return {input:0.25,output:1.5};
  if(model==='gemini-3.5-flash-lite')return {input:0.3,output:2.5};
  return {input:1.5,output:7.5};
}
export class GoogleProvider extends CompatibleProvider{
  constructor(key:string,budget:BudgetPort,options:{maxFormatRepairs?:number;responseFormat?:'json_object'|'json_schema';onInvalidReply?:(reply:InvalidStructuredReply)=>Promise<void>}={}){
    super('https://generativelanguage.googleapis.com/v1beta/openai',key,budget,
      {responseFormat:'json_object',reasoningEffort:'low',...options});
  }
  override generateStructured<T>(input:GenerationRequest<T>){
    // Gemini's completion limit includes thinking; reserve that space only when thinking is active.
    return super.generateStructured({...input,maxOutputTokens:input.disableThinking?input.maxOutputTokens:input.maxOutputTokens+1024});
  }
}

export class GoogleApiError extends Error{
  constructor(code:string,readonly diagnostic:{httpStatus:number;apiStatus:string|null;zeroQuota:boolean;
    freeTierQuota:boolean;billingMentioned:boolean;retrySeconds:number|null}){super(code);}
}
async function googleJson(response:Response){
  const max=response.ok?14_000_000:64_000;
  if(!response.body||Number(response.headers.get('content-length'))>max){
    await response.body?.cancel();throw Error('GOOGLE_RESPONSE_TOO_LARGE');
  }
  const reader=response.body.getReader(),chunks:Uint8Array[]=[];let size=0;
  try{while(true){const part=await reader.read();if(part.done)break;size+=part.value.length;
    if(size>max){await reader.cancel();throw Error('GOOGLE_RESPONSE_TOO_LARGE');}chunks.push(part.value);
  }}finally{reader.releaseLock();}
  let raw;try{raw=JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{
    throw Error(response.ok?'GOOGLE_RESPONSE_INVALID':'GOOGLE_HTTP_'+response.status);
  }
  if(!response.ok){
    const status=['RESOURCE_EXHAUSTED','PERMISSION_DENIED','INVALID_ARGUMENT','UNAUTHENTICATED','NOT_FOUND',
      'FAILED_PRECONDITION','UNAVAILABLE'].includes(raw?.error?.status)?'_'+raw.error.status:'';
    // Inspect bounded error text only in memory; persist diagnostic booleans, never raw messages/IDs.
    const message=JSON.stringify(raw);
    const delay=Number(response.headers.get('retry-after'));
    throw new GoogleApiError('GOOGLE_HTTP_'+response.status+status,{httpStatus:response.status,
      apiStatus:status?status.slice(1):null,zeroQuota:/limit["']?\s*[:=]\s*0\b|quota(?:value)?["']?\s*[:=]\s*0\b/i.test(message),
      freeTierQuota:/free[_ -]?tier/i.test(message),billingMentioned:/billing|insufficient.*(?:quota|credit|balance)/i.test(message),
      retrySeconds:response.headers.has('retry-after')&&Number.isFinite(delay)&&delay>=0&&delay<=3600?delay:null});
  }
  return raw;
}

export async function listGoogleModels(key:string,fetcher:typeof fetch=fetch){
  if(!key.trim())throw Error('GOOGLE_KEY_MISSING');
  const names:string[]=[];let pageToken:string|undefined;
  for(let page=0;page<5;page++){
    const url=new URL('https://generativelanguage.googleapis.com/v1beta/models');
    url.searchParams.set('pageSize','1000');if(pageToken)url.searchParams.set('pageToken',pageToken);
    const raw=await googleJson(await fetcher(url,{redirect:'error',headers:{'x-goog-api-key':key},
      signal:AbortSignal.timeout(20_000)}));
    if(!Array.isArray(raw.models))throw Error('GOOGLE_CATALOG_INVALID');
    for(const model of raw.models)if(typeof model.name==='string')names.push(model.name.replace(/^models\//,''));
    if(!raw.nextPageToken)return names;
    if(typeof raw.nextPageToken!=='string'||raw.nextPageToken.length>4000)throw Error('GOOGLE_CATALOG_INVALID');
    pageToken=raw.nextPageToken;
  }
  throw Error('GOOGLE_CATALOG_PAGE_LIMIT');
}

export async function generateGoogleImage(key:string,model:GoogleImageModel,prompt:string,fetcher:typeof fetch=fetch){
  if(!key.trim())throw Error('GOOGLE_KEY_MISSING');
  if(!GOOGLE_IMAGE_MODELS.includes(model))throw Error('GOOGLE_IMAGE_MODEL_NOT_ALLOWED');
  const modern=model==='gemini-nano-banana-2.1';
  const url=modern?'https://generativelanguage.googleapis.com/v1beta/interactions':
    'https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent';
  const body=modern?{model,input:[{type:'text',text:prompt}]}:
    {contents:[{parts:[{text:prompt}]}],generationConfig:{responseModalities:['TEXT','IMAGE'],
      imageConfig:{aspectRatio:'3:2',imageSize:'1K'}}};
  // Exactly one image request, no automatic retries and no provider fallback.
  const raw=await googleJson(await fetcher(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(180_000),
    headers:{'x-goog-api-key':key,'Content-Type':'application/json',...(modern?{'Api-Revision':'2026-05-20'}:{})},
    body:JSON.stringify(body)}));
  type Part={type?:string;data?:string;mime_type?:string;thought?:boolean;inlineData?:{data?:string;mimeType?:string}};
  const parts:Part[]=modern?[
    ...(Array.isArray(raw.outputs)?raw.outputs:[]),
    ...(Array.isArray(raw.steps)?raw.steps.flatMap((step:{type?:string;content?:Part[];outputs?:Part[]})=>
      step.type==='model_output'?[...(Array.isArray(step.content)?step.content:[]),...(Array.isArray(step.outputs)?step.outputs:[])]:[]):[]),
  ]:raw.candidates?.[0]?.content?.parts||[];
  const images=parts.filter(p=>!p.thought&&(modern?p.type==='image'&&typeof p.data==='string':p.inlineData?.data));
  if(images.length!==1)throw Error(images.length?'GOOGLE_IMAGE_COUNT_INVALID':'GOOGLE_IMAGE_NOT_RETURNED');
  const image=images[0],encoded=modern?image.data:image.inlineData?.data;
  const mime=modern?image.mime_type:image.inlineData?.mimeType;
  if(!['image/png','image/jpeg','image/webp'].includes(mime||'')||typeof encoded!=='string'||
    !encoded.length||encoded.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))throw Error('GOOGLE_IMAGE_INVALID');
  const bytes=Buffer.from(encoded,'base64');
  if(!bytes.length||bytes.length>10_000_000)throw Error('GOOGLE_IMAGE_SIZE_LIMIT');
  const usage=modern?raw.usage:raw.usageMetadata;
  const number=(value:unknown)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0?value:null;
  return {bytes,mime:mime!,model,prompt,
    usage:{inputTokens:number(modern?usage?.total_input_tokens:usage?.promptTokenCount),
      outputTokens:number(modern?usage?.total_output_tokens:usage?.candidatesTokenCount)},
    requestId:typeof raw.id==='string'&&/^[A-Za-z0-9_-]{1,200}$/.test(raw.id)?raw.id:undefined};
}

export function ensureWavBuffer(bytes:Buffer,mime='audio/wav'){
  if(bytes.length>=12&&bytes.subarray(0,4).toString('ascii')==='RIFF'&&bytes.subarray(8,12).toString('ascii')==='WAVE')return bytes;
  // Wrap raw signed 16-bit little-endian mono PCM (default 24 kHz) in a RIFF/WAVE header.
  const rateMatch=/rate=(\d+)/i.exec(mime);
  const sampleRate=rateMatch?Math.min(96000,Math.max(8000,Number(rateMatch[1]))):24000;
  const header=Buffer.alloc(44);
  header.write('RIFF',0,'ascii');
  header.writeUInt32LE(36+bytes.length,4);
  header.write('WAVE',8,'ascii');
  header.write('fmt ',12,'ascii');
  header.writeUInt32LE(16,16);
  header.writeUInt16LE(1,20);
  header.writeUInt16LE(1,22);
  header.writeUInt32LE(sampleRate,24);
  header.writeUInt32LE(sampleRate*2,28);
  header.writeUInt16LE(2,32);
  header.writeUInt16LE(16,34);
  header.write('data',36,'ascii');
  header.writeUInt32LE(bytes.length,40);
  return Buffer.concat([header,bytes]);
}

export async function generateGoogleSpeech(
  key:string,
  model:GoogleTtsModel,
  input:{text:string;voice?:string;style?:string},
  fetcher:typeof fetch=fetch,
){
  if(!key.trim())throw Error('GOOGLE_KEY_MISSING');
  if(!GOOGLE_TTS_MODELS.includes(model))throw Error('GOOGLE_TTS_MODEL_NOT_ALLOWED');
  const text=input.text.trim();
  if(!text||text.length>4000)throw Error('GOOGLE_TTS_TEXT_INVALID');
  const voice=input.voice?.trim()||'Kore';
  const body={
    model,
    input:[{
      type:'user_input',
      content:[{
        type:'text',
        text,
        ...(input.style?{annotations:[{type:'speech_metadata',style:input.style}]}:{}),
      }],
    }],
    response_format:{type:'audio'},
    generation_config:{speech_config:[{voice}]},
  };
  // Exactly one TTS request per call, bounded timeout and size.
  const raw=await googleJson(await fetcher('https://generativelanguage.googleapis.com/v1beta/interactions',{
    method:'POST',
    redirect:'error',
    signal:AbortSignal.timeout(90_000),
    headers:{'x-goog-api-key':key,'Content-Type':'application/json'},
    body:JSON.stringify(body),
  }));
  type AudioPart={type?:string;data?:string;mime_type?:string};
  const parts:AudioPart[]=[
    ...(Array.isArray(raw.outputs)?raw.outputs:[]),
    ...(Array.isArray(raw.steps)?raw.steps.flatMap((step:{type?:string;content?:AudioPart[];outputs?:AudioPart[]})=>
      step.type==='model_output'?[...(Array.isArray(step.content)?step.content:[]),...(Array.isArray(step.outputs)?step.outputs:[])]:[]):[]),
  ];
  const audio=parts.filter(p=>p.type==='audio'&&typeof p.data==='string'&&p.data.length>0).at(-1);
  if(!audio?.data)throw Error('GOOGLE_AUDIO_NOT_RETURNED');
  if(audio.data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(audio.data))throw Error('GOOGLE_AUDIO_INVALID');
  const rawBytes=Buffer.from(audio.data,'base64');
  if(!rawBytes.length||rawBytes.length>12_000_000)throw Error('GOOGLE_AUDIO_SIZE_LIMIT');
  const mime=audio.mime_type||'audio/wav';
  const bytes=mime==='audio/mpeg'||mime==='audio/mp3'?rawBytes:ensureWavBuffer(rawBytes,mime);
  const contentType=mime==='audio/mpeg'||mime==='audio/mp3'?'audio/mpeg':'audio/wav';
  return {bytes,contentType,model,voice};
}
