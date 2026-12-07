import Link from 'next/link';
import type {ReactNode} from 'react';
import {SiteFooter} from './SiteFooter';

export function InfoPage({title,children}:{title:ReactNode;children:ReactNode}){
 return <main className="panel info-room"><nav aria-label="讀者導覽"><Link href="/">← 今日閱讀</Link><Link href="/issues">出刊日曆</Link><Link href="/account">我的帳號</Link></nav>
  <h1>{title}</h1>
  <p className="info-updated">更新日期：2026-12-07 · 測試版</p>
  <div className="info-copy">{children}</div><SiteFooter/>
 </main>;
}
