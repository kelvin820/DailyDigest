import type {Metadata} from 'next';
import Script from 'next/script';
import './globals.css';
import './editor.css';
import './reader-learning.css';
export const metadata:Metadata={
 title:'Daily Digest by DayDay',
 description:'每天四篇世界故事，三種英文程度，搭配 AI 插畫、生詞與閱讀測驗。',
 openGraph:{title:'Daily Digest by DayDay',siteName:'Daily Digest by DayDay',type:'website',locale:'zh_TW'},
 ...(process.env.VERCEL_ENV==='preview'?{robots:{index:false,follow:false}}:{}),
};
export default function Layout({children}:{children:React.ReactNode}){
 return <html lang="zh-Hant"><body>{children}<Script src="/media-fallback.js" strategy="afterInteractive"/></body></html>;
}
