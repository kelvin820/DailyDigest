import Link from 'next/link';
import type {ReactNode} from 'react';
import {BrandLogo} from './BrandLogo';

export function SiteFooter({children}:{children?:ReactNode}){
 return <footer className="site-footer">
  <div className="site-footer-top"><BrandLogo/><p>{children||'每三天四篇世界故事，三種英文程度，陪你認識更大的世界。'}</p></div>
  <nav aria-label="網站資訊"><Link href="/about">關於 Daily Digest</Link><Link href="/disclaimer">內容與免責聲明</Link><Link href="/privacy">隱私說明</Link><Link href="/terms">使用說明</Link></nav>
  <p className="site-footer-note">內容以英文學習為目的；AI 參與製作，原始報導請見各篇來源。</p>
 </footer>;
}
