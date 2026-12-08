import {storyCountOf} from '../config/issue-settings.mjs';
import {editionSettings} from '../config/edition-settings.mjs';
import {validAssetPath,assetLabels} from './media/paths.mjs';
export const themes=Object.fromEntries(Object.entries(editionSettings).map(([key,value])=>[key,{...value,size:value.printSize}]));
import {esc,safeUrl,categories} from './render-shared.mjs';
export {esc,safeUrl,categories} from './render-shared.mjs';
import {renderAlternatingPrint,alternatingStyles} from './pdf/alternating-layout.mjs';
function issueLink(issue){try{if(!issue.webUrl||safeUrl(issue.webUrl)==='#')return '';const url=new URL(issue.webUrl);return ' · <a href="'+safeUrl(issue.webUrl)+'">'+esc(url.host+url.pathname)+'</a>'}catch{return ''}}
const shapes={
world:'<path d="M100 188V118h88v70M113 118V94h62v24" fill="#e1a76c"/><path d="M124 188v-42h37v42" fill="#efe9d9"/><path d="M355 190V85M400 190V110" fill="none"/><ellipse cx="355" cy="80" rx="38" ry="50" fill="#739e8f"/><ellipse cx="400" cy="105" rx="28" ry="39" fill="#739e8f"/><path d="M239 174h70m-63 0v22m57-22v22M241 156h67" fill="none"/><path d="M145 94V55l48 10-48 14" fill="#ad7972"/>',
business:'<path d="M175 186V88h230v98Z" fill="#e8d9bc"/><path d="M160 88l30-42h200l30 42Z" fill="#c69152"/><path d="M200 186v-61h54v61m30-60h93v37h-93z" fill="#efe9d9"/><path d="M324 141v-29h13v29l9 9v35h-30v-35z" fill="#739e8f"/><circle cx="461" cy="183" r="21" fill="#e8b763"/><path d="M452 183h18" fill="none"/>',
technology:'<rect x="214" y="83" width="150" height="91" rx="15" fill="#7a94b0"/><path d="M289 83V53" fill="none"/><circle cx="289" cy="49" r="8" fill="#d9a353"/><circle cx="252" cy="117" r="9" fill="#efe9d9"/><circle cx="325" cy="117" r="9" fill="#efe9d9"/><path d="M262 146h54M214 126h-37v39m187-39h37v39" fill="none"/><circle cx="240" cy="182" r="19" fill="#283e39"/><circle cx="337" cy="182" r="19" fill="#283e39"/><path d="M443 193v-40m0 19q-37-8-25-30 30 0 25 30m0-10q28-38 42-15-3 21-42 15" fill="#77976a"/>',
culture:'<path d="M155 75q65-26 139 11v112q-74-37-139-11z" fill="#e5c9a1"/><path d="M294 86q74-37 140-11v112q-66-26-140 11z" fill="#f9f4e6"/><path d="M294 86v112M173 102q46-11 96 9m-96 16q46-11 96 9m-96 16q46-11 96 9m45-50q46-19 96-9m-96 34q46-19 96-9m-96 34q46-19 96-9" fill="none"/><path d="M338 68V36l31 11-31 12" fill="#ad7972"/>',
nature:'<ellipse cx="300" cy="194" rx="143" ry="24" fill="#93b4bf"/><path d="M162 188V86m0 48q-57-5-44-45 38-5 44 45m0-25q50-54 70-11-15 30-70 11" fill="#77976a"/><path d="M320 168q-17-26-38-6 7 24 40 13l24-6-24-6" fill="#f6edce"/><path d="M375 104q-18-18-34 0m34 0q18-18 34 0M435 132q-15-15-29 0m29 0q15-15 29 0M416 192v-44m0 17l17-19" fill="none"/>',
science:'<path d="M234 57h61m-48 0v65l-48 70q-9 15 12 15h107q21 0 12-15l-48-70V57" fill="#eee9dc"/><path d="M223 161h81l24 35h-129z" fill="#8991ad"/><circle cx="260" cy="179" r="7" fill="#eee9dc"/><path d="M389 201v-96m0 36q-46-3-37-36 36 0 37 36m0 25q50-3 40-37-36-1-40 37" fill="#77976a"/><path d="M354 203h70" fill="none"/>'
};
export function artwork(category,n){return '<svg viewBox="0 0 600 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="'+esc(category)+' 原創分類圖示" xmlns="http://www.w3.org/2000/svg"><rect width="600" height="240" fill="#efe9d9"/><circle cx="490" cy="55" r="34" fill="#e8b763"/><path d="M0 188 Q110 135 235 185 T600 165 V240 H0Z" fill="#739e8f" opacity=".35"/><path d="M0 220 Q190 164 350 220 T600 200 V240 H0Z" fill="#739e8f" opacity=".6"/><g stroke="#283e39" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">'+(shapes[category]||shapes.nature)+'</g><text x="29" y="40" fill="#283e39" font-size="15" font-family="sans-serif" letter-spacing="3">DAYDAY FIELD NOTES / 0'+esc(n)+'</text></svg>'}
export function renderFigure(a,print=false,{issueDate='',imagePriority=a.order===1}={}){
  const image=a.image||{},path=print?image.rendition?.printPath:image.rendition?.webPath;
  if(image.kind==='icon'||!validAssetPath(path))return '<figure>'+artwork(a.category,a.order)+
    '<figcaption>DayDay · 原創分類圖示'+(image.kind!=='icon'?' · 無可用配圖，使用備援':'')+'</figcaption></figure>';
  const focal=image.focalPoint||{x:50,y:50};
  const x=Number.isFinite(focal.x)?Math.min(100,Math.max(0,focal.x)):50;
  const y=Number.isFinite(focal.y)?Math.min(100,Math.max(0,focal.y)):50;
  // Public reader requests can prove publication from the issue already cached
  // for the page, without looking up an asset and its private generation job.
  const webAsset=/^\/api\/editorial\/assets\/([a-f0-9]{64})\/web$/.exec(path);
  const src=!print&&webAsset&&/^\d{4}-\d{2}-\d{2}$/.test(issueDate)?'/api/issues/'+issueDate+'/images/'+webAsset[1]:path;
  const loading=print?'':' loading="'+(imagePriority?'eager':'lazy')+'"'+(imagePriority?' fetchpriority="high"':'');
  const dimensions=!print&&Number.isInteger(image.rendition?.width)&&Number.isInteger(image.rendition?.height)?' width="'+image.rendition.width+'" height="'+image.rendition.height+'"':'';
  const links=[['來源',image.sourcePage],['授權',image.licenseUrl]].filter(([,url])=>url&&safeUrl(url)!=='#')
    .map(([label,url])=>'<a href="'+safeUrl(url)+'" target="_blank" rel="noopener noreferrer">'+label+'</a>').join(' · ');
  return '<figure class="media-figure" data-asset-id="'+esc(image.assetId)+'"><div class="asset-visual">'+
    '<img src="'+esc(src)+'" alt="'+esc(image.alt)+'" decoding="async"'+loading+dimensions+' style="object-position:'+x+'% '+y+'%">'+
    '<div class="asset-fallback" hidden>'+artwork(a.category,a.order)+'</div></div><figcaption class="asset-credit">'+
    esc(assetLabels[image.kind]||'配圖')+' · '+esc(image.credit)+(image.caption?' · '+esc(image.caption):'')+
    (links?' · '+links:'')+'</figcaption><figcaption class="asset-fallback-credit" hidden>DayDay · 原創分類圖示 · 圖片載入失敗，使用備援</figcaption></figure>';
}
export function renderArticle(a,print=false,options={}){return '<div class="article-kicker"><span>'+String(a.order).padStart(2,"0")+' / '+esc(categories[a.category])+(a.contentKind==="knowledge"?" · KNOWLEDGE / 知識專題":a.contentKind==="update"?" · UPDATE / 更新":"")+'</span><span>'+esc(a.sources[0].publishedAt.slice(0,a.sources[0].publishedAtPrecision==='month'?7:10))+'</span></div><h2>'+esc(a.headline)+'</h2>'+a.sources.filter(s=>s.adapted).map(s=>'<div class="article-attribution">Adapted from <a href="'+safeUrl(s.url)+'">'+esc(s.author)+' / Global Voices</a> · <a href="'+safeUrl(s.licenseUrl)+'">CC BY 3.0</a> · Simplified by DayDay</div>').join('')+renderFigure(a,print,options)+'<div class="body-copy" lang="en">'+a.bodyParagraphs.map(p=>'<p>'+esc(p)+'</p>').join("")+'</div><div class="vocabulary">'+a.vocabulary.map(v=>print?'<div><b>'+esc(v.term)+'</b> · '+esc(v.meaningZhHant)+'<span>'+esc(v.definitionEn)+'</span></div>':'<details><summary>'+esc(v.term)+' <span>＋</span></summary><p>'+esc(v.definitionEn)+'<br>'+esc(v.meaningZhHant)+'</p></details>').join("")+'</div><div class="source-line">'+a.sources.map(s=>'<a href="'+safeUrl(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.publisher)+' ↗</a>').join(" · ")+(a.correctionNote?' · 更正：'+esc(a.correctionNote):"")+(a.eventDate?' · Event: '+esc(a.eventDate):"")+(a.updateNote?' · Update: '+esc(a.updateNote):"")+'</div>'}
function renderLegacyPrint(issue,mode){const c=themes[issue.edition],count=storyCountOf(issue),perPage=count/2;return '<div class="print-edition '+issue.edition+(count===4?' four-stories':'')+(mode==='ink'?' mode-ink':'')+'" style="--paper:'+(mode==="ink"?"#fff":c.paper)+';--accent:'+c.accent+';--body-size:'+c.size+'pt">'+[0,1].map(page=>'<section class="print-page"><header class="print-head"><div>DAYDAY / '+(count===4?'FOUR':'EIGHT')+' STORIES. EVERY DAY. YOUR LEVEL.</div><h1>'+(issue.edition==="senior"?"DAILY DIGEST":'<span class="masthead-wordmark">DAILY DIGEST</span>')+'</h1><div class="print-meta"><span>'+esc(issue.issueDate)+' · '+c.name+' / '+esc(issue.targetCefr)+'</span><b>'+(issue.isDemo?"DEMO · FICTIONAL STORIES":issue.reviewCopy?"PREVIEW EDITION":"DAILY EDITION")+'</b></div></header><div class="print-grid">'+issue.articles.slice(page*perPage,page*perPage+perPage).map(a=>'<article class="print-article" data-story="'+esc(a.storyId)+'">'+renderArticle(a,true)+'</article>').join("")+'</div><footer class="print-foot"><span>DayDay INC. · '+(issue.isDemo?"虛構樣刊 · 非真實新聞":issue.reviewCopy?"試閱刊 · 尚未正式發布":"每天一點英文，認識更大的世界。")+issueLink(issue)+'</span><span>'+(page+1)+' / 2</span></footer></section>').join("")+'</div>'}


// Future four-story renders use the approved two-page layout. Stored releases are immutable.
export function renderPrint(issue,mode){
 return storyCountOf(issue)===4?renderAlternatingPrint(issue,mode,artwork):renderLegacyPrint(issue,mode);
}
export function printStyles(issue,mode,legacyCss=''){
 return storyCountOf(issue)===4?alternatingStyles(themes[issue.edition],mode):legacyCss;
}
