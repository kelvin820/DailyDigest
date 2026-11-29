export async function checkPrintLayout(page, minimumPt, expectedStories = 8) {
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(async () => {
    await document.fonts.ready;
    const masthead=document.querySelector('.alternating-print .proof-head h1');
    if(masthead){const s=getComputedStyle(masthead),fonts=await document.fonts.load(s.fontWeight+' 34pt '+s.fontFamily);if(!fonts.length||fonts.some(f=>f.status!=='loaded'))throw Error('FONT_NOT_LOADED:MASTHEAD');}
    await Promise.all([...document.images].map(img => img.decode()));
    for (const family of (document.querySelector('.alternating-print')?['Proof Sans','Proof Serif','Proof CJK']:['DD Sans', 'DD Serif', 'DD CJK'])) {
      const fonts = await document.fonts.load(`14pt "${family}"`);
      if (!fonts.length || fonts.some(font => font.status !== 'loaded')) throw Error('FONT_NOT_LOADED:' + family);
    }
  });
  if(await page.locator('.alternating-print').count())return checkAlternatingLayout(page,minimumPt,expectedStories);
  const layout = await page.evaluate(() => ({
    pages: document.querySelectorAll('.print-page').length,natural:!!document.querySelector('.flow-page'),
    articles: [...document.querySelectorAll('.print-article')].map(e => ({
      storyId: e.dataset.story, height: e.clientHeight, scrollHeight: e.scrollHeight,
      width: e.clientWidth, scrollWidth: e.scrollWidth,
      childBottom: Math.max(...[...e.querySelectorAll('*')].map(x => x.getBoundingClientRect().bottom)),
      bottom: e.getBoundingClientRect().bottom,
      fontPt: Number.parseFloat(getComputedStyle(e.querySelector('.body-copy')).fontSize) * 72 / 96,
      visuals: e.querySelectorAll('svg, img').length,
      stackedFigure:!e.closest('.flow-print')||(()=>{const title=e.querySelector('h2').getBoundingClientRect(),figure=e.querySelector('figure').getBoundingClientRect(),body=e.querySelector('.body-copy').getBoundingClientRect();return figure.top>=title.bottom-1&&Math.abs(figure.width-body.width)<=1&&Math.abs(figure.left-body.left)<=1&&body.top>=figure.bottom-1;})(),
    })),
    missingImages: [...document.images].some(img => !img.complete || img.naturalWidth === 0),
    pageOverflow: [...document.querySelectorAll('.print-page')].some(e => e.scrollHeight > e.clientHeight + 1),
  }));
  if (!layout.pages || layout.articles.length !== expectedStories) throw Error('PDF_STORY_COUNT');
  if (layout.missingImages || layout.articles.some(a => a.visuals < 1)) throw Error('PDF_MISSING_IMAGE');
  if (layout.articles.some(a=>!a.stackedFigure)) throw Error('PDF_ARTICLE_FLOW');
  if (layout.pageOverflow || layout.articles.some(a => a.scrollHeight > a.height + 1 ||
    a.scrollWidth > a.width + 1 || a.childBottom > a.bottom + 1)) throw Error('PDF_OVERFLOW');
  if (layout.articles.some(a => a.fontPt < minimumPt - 0.01)) throw Error('PDF_BODY_TOO_SMALL');
  return layout;
}


async function checkAlternatingLayout(page,minimumPt,expectedStories){
 // Long saved A1 drafts can place words under the full image, like upper levels.
 // Preserve the approved default whenever it fits; never shrink type or crop art.
 await page.evaluate(()=>{
  const root=document.querySelector('.alternating-print');if(!root.classList.contains('elementary'))return;
  for(const row of root.querySelectorAll('.story-row')){
   const copy=row.querySelector('.copy'),r=row.getBoundingClientRect(),c=copy.getBoundingClientRect(),words=copy.querySelector('.vocabulary');
   if(words&&(c.top<r.top||c.bottom>r.bottom)){
    row.classList.add('dense-story');row.querySelector('figure').append(words);
   }
  }
 });
 const layout=await page.evaluate(()=>{
  const root=document.querySelector('.alternating-print'),sheets=[...root.querySelectorAll('.proof-sheet')];
  return {pages:sheets.length,natural:false,template:root.dataset.pdfTemplate,
   sheets:sheets.map(s=>{
    const p=s.getBoundingClientRect(),footer=s.querySelector('footer'),f=footer?.getBoundingClientRect(),rows=[...s.querySelectorAll('.story-row')];
    return {stories:rows.length,headers:s.querySelectorAll('.proof-head h1').length,headerLogos:s.querySelectorAll('header img').length,footerLogos:footer?.querySelectorAll('img').length,
     bottomMm:f?(p.bottom-f.bottom)*25.4/96:-1,bodyGapMm:f&&rows.length?(f.top-rows.at(-1).getBoundingClientRect().bottom)*25.4/96:-1};
   }),
   articles:[...root.querySelectorAll('.story-row')].map((e,index)=>{
    const r=e.getBoundingClientRect(),copy=e.querySelector('.copy'),figure=e.querySelector('figure'),visual=figure.querySelector('img,svg'),v=visual?.getBoundingClientRect(),vocab=e.querySelector('.vocabulary');
    const img=figure.querySelector('img'),style=img&&getComputedStyle(img),c=copy.getBoundingClientRect();
    return {storyId:e.dataset.story,height:e.clientHeight,scrollHeight:e.scrollHeight,width:e.clientWidth,scrollWidth:e.scrollWidth,
     childBottom:Math.max(...[...e.querySelectorAll('*')].map(x=>x.getBoundingClientRect().bottom)),bottom:r.bottom,
     childrenFit:[...e.children].every(x=>{const b=x.getBoundingClientRect();return b.top>=r.top-1&&b.bottom<=r.bottom+1&&b.left>=r.left-1&&b.right<=r.right+1;}),
     fontPt:parseFloat(getComputedStyle(e.querySelector('.body-copy')).fontSize)*72/96,visuals:visual?1:0,
     alternating:!!v&&(v.left>c.left)===(index%2===0),
     fullImage:!img||style.objectFit==='contain'&&style.clipPath==='none'&&Math.abs(v.width/v.height-img.naturalWidth/img.naturalHeight)<.005,
     vocabularyPlacement:!!vocab&&(root.classList.contains('upper')||e.classList.contains('dense-story')?vocab.parentElement===figure&&vocab.getBoundingClientRect().top>=v.bottom-1:vocab.parentElement===copy),
    };
   }),
   missingImages:[...document.images].some(i=>!i.complete||!i.naturalWidth),
   pageOverflow:sheets.some(s=>s.scrollHeight>s.clientHeight+1||s.scrollWidth>s.clientWidth+1),
  };
 });
 if(layout.pages!==2||layout.articles.length!==expectedStories||layout.sheets.some(s=>s.stories!==2))throw Error('PDF_STORY_COUNT');
 if(layout.missingImages||layout.articles.some(a=>!a.visuals))throw Error('PDF_MISSING_IMAGE');
 if(layout.sheets.some(s=>s.headers!==1||s.headerLogos!==0||s.footerLogos!==1||s.bottomMm<1.9||s.bottomMm>2.1))throw Error('PDF_PAGE_FURNITURE');
 if(layout.articles.some(a=>!a.alternating||!a.fullImage||!a.vocabularyPlacement))throw Error('PDF_ARTICLE_FLOW');
 if(layout.pageOverflow||layout.sheets.some(s=>s.bodyGapMm<3)||layout.articles.some(a=>!a.childrenFit||a.scrollHeight>a.height+1||a.scrollWidth>a.width+1||a.childBottom>a.bottom+1))throw Error('PDF_OVERFLOW');
 if(layout.articles.some(a=>a.fontPt<minimumPt-.01))throw Error('PDF_BODY_TOO_SMALL');
 return layout;
}
