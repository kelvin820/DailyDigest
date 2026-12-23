import type {Metadata,Viewport} from 'next';
import Script from 'next/script';
import {siteUrl} from '../lib/site-url';
import './globals.css';
import './editor.css';
import './reader-learning.css';

export const metadata:Metadata={
 metadataBase:new URL(siteUrl()),
 title:{
  default:'Daily Digest by DayDay',
  template:'%s | Daily Digest by DayDay',
 },
 description:'每天四篇世界新聞，國小 A1、國中 A2、高中 B1 三種英文分級閱讀，搭配原創插畫、點字查詞、AI 自然語音與閱讀測驗。',
 openGraph:{
  title:'Daily Digest by DayDay',
  description:'每天四篇世界新聞，國小 A1、國中 A2、高中 B1 三種英文分級閱讀。',
  siteName:'Daily Digest by DayDay',
  type:'website',
  locale:'zh_TW',
 },
 twitter:{
  card:'summary_large_image',
  title:'Daily Digest by DayDay',
  description:'每天四篇世界新聞，國小 A1、國中 A2、高中 B1 三種英文分級閱讀。',
 },
 ...(process.env.VERCEL_ENV==='preview'?{robots:{index:false,follow:false}}:{}),
};

export const viewport:Viewport={
 width:'device-width',
 initialScale:1,
 viewportFit:'cover',
 themeColor:'#F7E2D2',
};

export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="zh-Hant"><body>{children}<Script src="/media-fallback.js" strategy="afterInteractive"/></body></html>;
}
