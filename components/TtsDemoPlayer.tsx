'use client';
import {useCallback,useEffect,useRef,useState} from 'react';
import {AlertCircle,ExternalLink,Pause,Play,RefreshCw,Volume2} from 'lucide-react';
import {TTS_DEMO_SAMPLES,TTS_DEMO_VOICES,type TtsDemoSampleId,type TtsDemoVoiceId} from '../lib/media/tts-demo';

type ClipState={
 status:'idle'|'loading'|'ready'|'error';
 audioUrl?:string;
 contentType?:string;
 bytes?:number;
 latencyMs?:number;
 cache?:string;
 errorCode?:string;
};

function formatKb(bytes?:number){
 if(!bytes||bytes<=0)return '';
 return `${Math.round(bytes/1024)} KB`;
}

export function TtsDemoPlayer(){
 const [sampleId,setSampleId]=useState<TtsDemoSampleId>('elementary');
 const [clips,setClips]=useState<Record<string,ClipState>>({});
 const [playingKey,setPlayingKey]=useState<string|null>(null);
 const audioRefs=useRef<Record<string,HTMLAudioElement|null>>({});
 const urlsRef=useRef<Set<string>>(new Set());

 const sample=TTS_DEMO_SAMPLES.find(s=>s.id===sampleId)??TTS_DEMO_SAMPLES[0];

 useEffect(()=>{
  const urls=urlsRef.current;
  return()=>{
   for(const u of urls)URL.revokeObjectURL(u);
   urls.clear();
  };
 },[]);

 const pauseAllExcept=useCallback((keepKey?:string)=>{
  for(const [k,el] of Object.entries(audioRefs.current)){
   if(k!==keepKey&&el&&!el.paused)el.pause();
  }
 },[]);

 const loadAndPlay=useCallback(async(voiceId:TtsDemoVoiceId,forceReload=false)=>{
  const clipKey=`${sampleId}:${voiceId}`;
  const current=clips[clipKey];

  if(!forceReload&&current?.status==='ready'&&current.audioUrl){
   const el=audioRefs.current[clipKey];
   if(el){
    if(!el.paused){
     el.pause();
     setPlayingKey(null);
     return;
    }
    pauseAllExcept(clipKey);
    try{
     await el.play();
     setPlayingKey(clipKey);
    }catch{/* user can tap native controls */}
    return;
   }
  }

  pauseAllExcept();
  setPlayingKey(null);
  setClips(prev=>({...prev,[clipKey]:{status:'loading'}}));

  try{
   const endpoint=`/api/tts-demo?sample=${encodeURIComponent(sampleId)}&voice=${encodeURIComponent(voiceId)}`;
   let res=await fetch(endpoint);
   if(res.status===202){
    await new Promise(r=>window.setTimeout(r,2000));
    res=await fetch(endpoint);
   }
   if(!res.ok){
    const body=await res.json().catch(()=>({error:'AUDIO_UNAVAILABLE'})) as {error?:string};
    setClips(prev=>({...prev,[clipKey]:{status:'error',errorCode:body.error||'AUDIO_UNAVAILABLE'}}));
    return;
   }
   const latencyMs=Number(res.headers.get('x-dayday-audio-latency-ms')||'0');
   const headerBytes=Number(res.headers.get('x-dayday-audio-bytes')||'0');
   const cache=res.headers.get('x-dayday-audio-cache')||'';
   const contentType=res.headers.get('content-type')||'audio/mpeg';
   const blob=await res.blob();
   const audioUrl=URL.createObjectURL(blob);
   urlsRef.current.add(audioUrl);

   setClips(prev=>({
    ...prev,
    [clipKey]:{
     status:'ready',
     audioUrl,
     contentType,
     bytes:headerBytes||blob.size,
     latencyMs,
     cache,
    },
   }));

   window.setTimeout(()=>{
    const el=audioRefs.current[clipKey];
    if(el){
     pauseAllExcept(clipKey);
     el.play().then(()=>setPlayingKey(clipKey)).catch(()=>{});
    }
   },40);
  }catch{
   setClips(prev=>({...prev,[clipKey]:{status:'error',errorCode:'NETWORK_ERROR'}}));
  }
 },[clips,pauseAllExcept,sampleId]);

 const hasDisabledError=Object.values(clips).some(c=>c.errorCode==='GCP_TTS_SERVICE_DISABLED');
 const hasBlockedError=Object.values(clips).some(c=>c.errorCode==='GCP_TTS_KEY_BLOCKED');

 return (
  <div className="tts-demo">
   <div className="tts-demo-tabs" role="tablist" aria-label="選擇試聽文章程度">
    {TTS_DEMO_SAMPLES.map(item=>(
     <button
      key={item.id}
      type="button"
      role="tab"
      aria-selected={item.id===sampleId}
      className={item.id===sampleId?'tts-demo-tab active':'tts-demo-tab'}
      onClick={()=>{pauseAllExcept();setPlayingKey(null);setSampleId(item.id);}}
     >
      <span>{item.label}</span>
      <span className="tts-demo-cefr">{item.cefr}</span>
     </button>
    ))}
   </div>

   <section className="tts-demo-passage" aria-label="試聽新聞原文">
    <p className="tts-demo-kicker">試聽原文 · {sample.cefr}</p>
    <h2>{sample.headline}</h2>
    {sample.paragraphs.map((p,i)=><p key={i}>{p}</p>)}
   </section>

   {(hasDisabledError||hasBlockedError)&&(
    <aside className="tts-demo-alert" role="alert">
     <AlertCircle size={18} aria-hidden="true"/>
     <div>
      {hasDisabledError?(
       <>
        <strong>Google Cloud 專案尚未啟用「Cloud Text-to-Speech API」</strong>
        <p>請用原本設定 Gemini Key 的同一個 Google 帳號開啟下方連結，點一下「啟用 (Enable)」即可（每月免費 100 萬字元），啟用後等約 30 秒再按「重試」就能直接試聽！</p>
        <p>
         <a href="https://console.cloud.google.com/apis/library/texttospeech.googleapis.com" target="_blank" rel="noopener noreferrer">
          前往 Google Cloud Console 啟用 Cloud Text-to-Speech API <ExternalLink size={13} aria-hidden="true"/>
         </a>
        </p>
       </>
      ):(
       <>
        <strong>目前的 API Key 沒有呼叫 Cloud Text-to-Speech API 的權限</strong>
        <p>您的 Gemini Key 可能有設定「API 限制」，請在 Google Cloud Console → API 和服務 → 憑證中勾選放行 <code>Cloud Text-to-Speech API</code>，或在 Vercel 新增環境變數 <code>GOOGLE_CLOUD_TTS_API_KEY</code>。</p>
       </>
      )}
     </div>
    </aside>
   )}

   <div className="tts-demo-list">
    {TTS_DEMO_VOICES.map(voice=>{
     const clipKey=`${sampleId}:${voice.id}`;
     const state=clips[clipKey]??{status:'idle'};
     const isPlaying=playingKey===clipKey;
     const rate=sampleId==='elementary'?voice.elementaryRate:voice.seniorRate;
     return (
      <article key={voice.id} className={`tts-demo-card ${voice.provider==='gemini'?'is-control':''}`}>
       <div className="tts-demo-card-head">
        <div>
         <h3>{voice.label}</h3>
         <p className="tts-demo-sub">{voice.subtitle}</p>
         <p className="tts-demo-tier">
          {voice.tierNote}
          {voice.provider==='google-cloud'&&rate!==1?` · 示範語速 ${rate}x`:''}
         </p>
        </div>
        <button
         type="button"
         className="tts-demo-btn"
         disabled={state.status==='loading'}
         onClick={()=>void loadAndPlay(voice.id,state.status==='error')}
        >
         {state.status==='loading'
          ?'合成中…'
          :state.status==='error'
           ?<><RefreshCw size={14} aria-hidden="true"/> 重試</>
           :isPlaying
            ?<><Pause size={14} aria-hidden="true"/> 暫停</>
            :state.status==='ready'
             ?<><Play size={14} aria-hidden="true"/> 播放</>
             :<><Volume2 size={14} aria-hidden="true"/> 試聽</>}
        </button>
       </div>

       {state.status==='ready'&&state.audioUrl&&(
        <div className="tts-demo-player">
         <audio
          ref={el=>{audioRefs.current[clipKey]=el;}}
          controls
          preload="none"
          src={state.audioUrl}
          onPlay={()=>{pauseAllExcept(clipKey);setPlayingKey(clipKey);}}
          onPause={()=>{if(playingKey===clipKey)setPlayingKey(null);}}
          onEnded={()=>{if(playingKey===clipKey)setPlayingKey(null);}}
         />
         <div className="tts-demo-meta">
          <span>格式：{state.contentType?.includes('mpeg')?'MP3':'WAV'}</span>
          {state.bytes?<span>檔案大小：{formatKb(state.bytes)}</span>:null}
          {state.latencyMs?<span>首次合成耗時：{(state.latencyMs/1000).toFixed(2)} 秒</span>:null}
          {state.cache?<span>快取：{state.cache==='hit'?'已快取（秒播）':'剛合成並已快取'}</span>:null}
         </div>
        </div>
       )}

       {state.status==='error'&&(
        <p className="tts-demo-err" role="status">
         {state.errorCode==='GCP_TTS_SERVICE_DISABLED'
          ?'尚未在 Google Cloud 專案啟用 Cloud Text-to-Speech API（請見上方 1 鍵啟用連結）。'
          :state.errorCode==='GCP_TTS_KEY_BLOCKED'
           ?'此 API Key 未放行 Cloud Text-to-Speech API（請見上方說明）。'
           :`暫時無法取得語音（${state.errorCode||'AUDIO_UNAVAILABLE'}）。`}
        </p>
       )}
      </article>
     );
    })}
   </div>
  </div>
 );
}
