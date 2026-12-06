'use client';
import {useSyncExternalStore} from 'react';
import Link from 'next/link';
import {subscribe,listSettings} from '../lib/reader/storage';
import {viewSchema} from '../lib/reader/account-records';
import {editions} from '../config/editions';
export function RecentReading({scope}:{scope:string}){
 const prefix='dd:view:v1:'+scope+':',raw=useSyncExternalStore(subscribe,()=>JSON.stringify(listSettings(prefix)),()=>'[]');
 const entries=(JSON.parse(raw) as [string,string|null][]).flatMap(([,raw])=>{try{const p=viewSchema.safeParse(JSON.parse(raw||'null'));return p.success?[p.data]:[];}catch{return [];}}).sort((a,b)=>b.viewedAt.localeCompare(a.viewedAt)).slice(0,10);
 return <section aria-label="最近瀏覽"><h2>最近瀏覽</h2>{entries.length?<ul>{entries.map(view=><li key={JSON.stringify([view.issueDate,view.edition,view.storyId])}><Link href={'/issues/'+view.issueDate+(view.storyId?'/stories/'+encodeURIComponent(view.storyId):'')+'?edition='+view.edition}>{view.issueDate} · {editions[view.edition].label}{view.storyId?' · 單篇閱讀':' · 整期閱讀'}</Link></li>)}</ul>:<p>開啟期刊後會在這裡留下紀錄。</p>}</section>;
}
