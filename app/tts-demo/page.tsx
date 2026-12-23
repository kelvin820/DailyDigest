import type {Metadata} from 'next';
import Link from 'next/link';
import {TtsDemoPlayer} from '../../components/TtsDemoPlayer';

export const metadata:Metadata={
 title:'Google Cloud TTS 音質試聽比較',
 description:'比較 Google Cloud Chirp 3 HD、Neural2 與 Gemini 3.8 Flash-Lite 朗讀 Daily Digest 新聞的實際效果。',
 robots:{index:false,follow:false},
};

export default function TtsDemoPage(){
 return (
  <main className="tts-demo-page">
   <header className="tts-demo-header">
    <Link href="/" className="tts-demo-back">← 返回報紙首頁</Link>
    <h1>語音朗讀 A/B 音質試聽台</h1>
    <p>用同一篇 Daily Digest 新聞，直接比較 <strong>Google Cloud TTS（每月 100 萬字免費、壓縮 MP3）</strong> 與目前 <strong>Gemini 3.8 Flash-Lite TTS</strong> 的真實人聲效果、合成速度與檔案大小。</p>
   </header>
   <TtsDemoPlayer/>
  </main>
 );
}
