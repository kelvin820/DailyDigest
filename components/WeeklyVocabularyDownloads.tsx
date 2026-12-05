'use client';
import {useEffect,useState} from 'react';
import {editions,editionKeys,type Edition} from '../config/editions';
type Week={weekStart:string;weekEnd:string;counts:Record<Edition,{issues:number;words:number}>};
export function WeeklyVocabularyDownloads(){
 const [weeks,setWeeks]=useState<Week[]>([]),[failed,setFailed]=useState(false),[loaded,setLoaded]=useState(false);
 useEffect(()=>{const controller=new AbortController();fetch('/api/weekly-vocabulary',{signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();return r.json();}).then(data=>{setWeeks(data.weeks);setLoaded(true);}).catch(()=>{if(!controller.signal.aborted){setFailed(true);setLoaded(true);}});return()=>controller.abort();},[]);
 return <section className="weekly-vocabulary-downloads" aria-labelledby="weekly-print-title"><h2 id="weekly-print-title">每週生詞表 · 老師／家長列印</h2><p>每週日 13:00（台北時間）整理當週已刊生詞，三個程度分開下載。未刊或較晚發布的內容不會補入已完成的生詞表。</p>
  {!loaded?<p role="status">正在載入生詞表…</p>:failed?<p>暫時無法載入，請稍後重新整理。</p>:weeks.length?weeks.map(week=><div key={week.weekEnd} className="weekly-print-row"><h3>{week.weekStart} — {week.weekEnd}</h3>{editionKeys.map(e=><a key={e} href={`/api/weekly-vocabulary/${week.weekEnd}?edition=${e}`}>{editions[e].label} PDF · {week.counts[e].issues} 期／{week.counts[e].words} 詞</a>)}</div>):<p>首份生詞表會在週日整理完成後出現。</p>}
 </section>;
}
