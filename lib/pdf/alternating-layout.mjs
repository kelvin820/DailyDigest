import {editionSettings} from '../../config/edition-settings.mjs';
import {validAssetPath,assetLabels} from '../media/paths.mjs';
import {esc,safeUrl,categories} from '../render-shared.mjs';

// Approved V4: two stories per A4 page, full artwork, repeated masthead, edge footer.
export const PDF_TEMPLATE_VERSION='alternating-v4';
export function alternatingStyles(conf,mode='color'){const paper=mode==='ink'?'#fff':conf.paper,accent=mode==='ink'?'#20201e':conf.accent;return `
@font-face{font-family:Proof Sans;src:url('/fonts/NotoSans-Regular.ttf')}
@font-face{font-family:Proof CJK;src:url('/fonts/NotoSansTC.ttf')}
@font-face{font-family:Proof Serif;src:url('/fonts/Newsreader.ttf');font-weight:100 900}
@font-face{font-family:Proof Elementary;src:url('/fonts/PlayfairDisplay.ttf');font-weight:100 900}
@font-face{font-family:Proof Junior;src:url('/fonts/OldStandard-Bold.ttf');font-weight:700}
@font-face{font-family:Proof Senior;src:url('/fonts/LibreCaslonText.ttf');font-weight:400 700}
@page{size:A4;margin:0}
*{box-sizing:border-box}html{background:${paper};print-color-adjust:exact;-webkit-print-color-adjust:exact}
body{margin:0;background:${paper};color:#20201e;font-family:'Proof Sans','Proof CJK',sans-serif}
a{color:inherit;text-decoration:none}.proof-sheet{position:relative;width:210mm;height:297mm;background:${paper};padding:9mm 12mm 14mm;display:flex;flex-direction:column;break-after:page;page-break-after:always}.proof-sheet:last-child{break-after:auto;page-break-after:auto}
.proof-head{border-top:2px solid #20201e;margin-bottom:1mm;flex-shrink:0}
.topline{display:flex;align-items:center;justify-content:space-between;padding-top:2mm;font-size:7pt;letter-spacing:1.2px}
.proof-head h1{font:600 34pt/1 'Proof Elementary',serif;letter-spacing:-1pt;text-align:center;margin:1mm 0 2mm}
.junior .proof-head h1{font-family:'Proof Junior';font-size:36pt}.senior .proof-head h1{font-family:'Proof Senior';font-size:32pt}
.dateline{display:flex;justify-content:space-between;gap:4mm;border-top:.5pt solid #20201e;border-bottom:1.5pt double #20201e;padding:1mm 0;font-size:7pt;letter-spacing:.3px}
.stories{display:grid;grid-template-rows:repeat(2,minmax(0,1fr));flex:1;min-height:0}
.story-row{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);column-gap:8mm;align-items:center;min-height:0;padding:2mm 0;border-bottom:.5pt solid #686259;break-inside:avoid;page-break-inside:avoid}
.story-row:nth-child(even){grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr)}
.story-row:nth-child(even) .copy{grid-column:2;grid-row:1}.story-row:nth-child(even) figure{grid-column:1;grid-row:1}
.upper .story-row{grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);column-gap:6mm}.upper .story-row:nth-child(even){grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)}
.senior .story-row{grid-template-columns:minmax(0,1.3fr) minmax(0,.7fr)}.senior .story-row:nth-child(even){grid-template-columns:minmax(0,.7fr) minmax(0,1.3fr)}
.story-row.dense-story{grid-template-columns:minmax(0,1.2fr) minmax(0,.8fr);column-gap:6mm}.story-row.dense-story:nth-child(even){grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)}
.dense-story .vocabulary{margin-top:2mm;padding-top:1.7mm}.dense-story .word+.word{margin-top:1.5mm}
.copy{min-width:0}.kicker{display:flex;justify-content:space-between;gap:2mm;font-size:7pt;letter-spacing:.6px;color:${accent};font-weight:700;text-transform:uppercase}
h2{font:600 20pt/1.06 'Proof Serif',serif;letter-spacing:-.25pt;margin:2.5mm 0 3mm}
.upper h2{font-size:18.5pt;margin:2mm 0}.upper .vocabulary{margin-top:2mm;padding-top:1.7mm}.upper .word+.word{margin-top:1.5mm}
.body-copy{font-size:${conf.printSize}pt;line-height:1.38;hyphens:none;overflow-wrap:normal}.body-copy p{margin:0 0 2.2mm}
.senior .body-copy{line-height:1.34}
.vocabulary{display:block;clear:none;border-top:.5pt solid #20201e55;margin-top:3mm;padding-top:2.3mm;font-size:8.3pt;line-height:1.4}
.word+.word{margin-top:2mm}.word b{font-size:9pt;color:${accent}}.meaning{margin-left:1.5mm}.definition{display:block;margin-top:.6mm}
.sources{margin-top:2.5mm;font-size:7pt;line-height:1.4;color:#504a43}.sources a{text-decoration:underline;text-underline-offset:2px}
figure{min-width:0;width:100%;margin:0;break-inside:avoid}.story-image{display:block;width:100%;height:auto;object-fit:contain;object-position:center;max-height:none;clip-path:none}
figcaption{font-size:7pt;line-height:1.45;margin-top:2mm;color:#59524a}.figure-note{display:block;font-size:6.6pt}
.page-footer{position:absolute;left:12mm;right:12mm;bottom:2mm;display:flex;align-items:center;justify-content:space-between;gap:4mm;font-size:7pt;line-height:1.2;color:#504a43}.footer-publisher{display:block;width:27mm;height:auto}.page-footer span:last-child{white-space:nowrap}
.mode-ink .story-image,.mode-ink .footer-publisher,.mode-ink figure svg{filter:grayscale(1)}
figure svg{display:block;width:100%;height:auto}
@media screen{body{width:210mm;margin:0 auto}.proof-sheet{margin-bottom:6mm;box-shadow:0 1px 8px #20201e22}}
`}

function vocabulary(a){return `<div class="vocabulary">${a.vocabulary.map(v=>`<div class="word"><b>${esc(v.term)}</b><span class="meaning">${esc(v.meaningZhHant)}</span><span class="definition">${esc(v.definitionEn)}</span></div>`).join('')}</div>`;}
function figure(a,upper,artwork){
 const image=a.image||{},path=image.rendition?.printPath;
 if(image.kind!=='icon'&&!validAssetPath(path))throw Error('PDF_MISSING_IMAGE');
 const visual=image.kind!=='icon'&&validAssetPath(path)?`<img class="story-image" src="${esc(path)}" alt="${esc(image.alt)}">`:artwork(a.category,a.order);
 const links=[['來源',image.sourcePage],['授權',image.licenseUrl]].filter(([,url])=>url&&safeUrl(url)!=='#').map(([label,url])=>`<a href="${safeUrl(url)}">${label}</a>`).join(' · ');
 const caption=image.kind==='generated_illustration'?'DayDay 原創 AI 插畫<span class="figure-note">主題概念插畫，非事件照片</span>':esc(assetLabels[image.kind]||'DayDay 原創分類圖示')+(image.credit?' · '+esc(image.credit):'')+(links?' · '+links:'');
 return `<figure>${visual}<figcaption>${caption}</figcaption>${upper?vocabulary(a):''}</figure>`;
}
function article(a,upper,artwork){
 const kind=a.contentKind==='knowledge'?' · KNOWLEDGE / 知識專題':a.contentKind==='update'?' · UPDATE / 更新':'';
 const notes=(a.correctionNote?' · 更正：'+esc(a.correctionNote):'')+(a.eventDate?' · Event: '+esc(a.eventDate):'')+(a.updateNote?' · Update: '+esc(a.updateNote):'');
 return `<article class="story-row" data-story="${esc(a.storyId)}"><div class="copy"><div class="kicker"><span>${String(a.order).padStart(2,'0')} / ${esc(categories[a.category])}${kind}</span><span>${esc(a.sources[0].publishedAt.slice(0,a.sources[0].publishedAtPrecision==='month'?7:10))}</span></div><h2>${esc(a.headline)}</h2>${a.sources.filter(s=>s.adapted).map(s=>`<p class="sources">Adapted from <a href="${safeUrl(s.url)}">${esc(s.author)} / Global Voices</a> · <a href="${safeUrl(s.licenseUrl)}">CC BY 3.0</a> · Simplified by DayDay</p>`).join('')}<div class="body-copy" lang="en">${a.bodyParagraphs.map(p=>`<p>${esc(p)}</p>`).join('')}</div>${upper?'':vocabulary(a)}<div class="sources">${a.sources.map(s=>`<a href="${safeUrl(s.url)}">${esc(s.publisher)} ↗</a>`).join(' · ')}${notes}</div></div>${figure(a,upper,artwork)}</article>`;
}
export function renderAlternatingPrint(issue,mode,artwork){
 const conf=editionSettings[issue.edition],edition=esc(conf.name)+' / '+esc(issue.targetCefr),date=esc(issue.issueDate);
 const label=issue.isDemo?'DEMO · FICTIONAL STORIES':issue.reviewCopy?'試閱刊 · 尚未正式發布':'DAILY EDITION';
 return `<div class="alternating-print ${esc(issue.edition)}${issue.edition==='elementary'?'':' upper'}${mode==='ink'?' mode-ink':''}" data-pdf-template="${PDF_TEMPLATE_VERSION}">${[0,1].map(index=>`<section class="proof-sheet"><header class="proof-head"><div class="topline"><span>THE WORLD, A LITTLE EVERY DAY.</span></div><h1>DAILY DIGEST</h1><div class="dateline"><span>${date} · TAIPEI</span><span>${edition}</span><span>${label}</span></div></header><main class="stories">${issue.articles.slice(index*2,index*2+2).map(a=>article(a,issue.edition!=='elementary',artwork)).join('')}</main><footer class="page-footer"><img class="footer-publisher" src="/branding/dayday-wordmark-dark.png" alt="DayDay Inc."><span>${date} · ${edition}</span><span>${index+1} / 2</span></footer></section>`).join('')}</div>`;
}
