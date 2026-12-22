'use client';
import {Fragment} from 'react';
import {renderArticle,renderFigure,categories,safeUrl} from '../lib/render.mjs';
import {sentences} from '../lib/content/core.mjs';
import type {ArticleView} from '../lib/schemas/edition';

const WORD_SPLIT=/([A-Za-z](?:[A-Za-z'-]*[A-Za-z])?)/g;
const IS_WORD=/^[A-Za-z](?:[A-Za-z'-]*[A-Za-z])?$/;

// Keep shared HTML renderer for print views and non-interactive surfaces;
// provide accessible tap-to-lookup tokens and live sentence highlighting for interactive reading.
export function ArticleContent({
 article,
 print=false,
 issueDate,
 imagePriority,
 activeSentenceIndex,
 selectedWord,
 onWordClick,
}:{
 article:ArticleView;
 print?:boolean;
 issueDate?:string;
 imagePriority?:boolean;
 activeSentenceIndex?:number|null;
 selectedWord?:string|null;
 onWordClick?:(word:string,sentence:string,triggerEl:HTMLButtonElement)=>void;
}){
 if(print||!onWordClick){
  return <div dangerouslySetInnerHTML={{__html:renderArticle(article,print,{issueDate,imagePriority})}}/>;
 }
 const figureHtml=renderFigure(article,false,{issueDate:issueDate??'',imagePriority:imagePriority??article.order===1});
 let sentenceCursor=0;
 return <div>
  <div className="article-kicker">
   <span>{String(article.order).padStart(2,'0')} / {categories[article.category]}{article.contentKind==='knowledge'?' · KNOWLEDGE / 知識專題':article.contentKind==='update'?' · UPDATE / 更新':''}</span>
   <span>{article.sources[0].publishedAt.slice(0,article.sources[0].publishedAtPrecision==='month'?7:10)}</span>
  </div>
  <h2>{article.headline}</h2>
  {article.sources.filter(s=>s.adapted).map(s=><div className="article-attribution" key={s.url}>
   Adapted from <a href={safeUrl(s.url)}>{s.author} / Global Voices</a> · <a href={safeUrl(s.licenseUrl)}>CC BY 3.0</a> · Simplified by DayDay
  </div>)}
  <div dangerouslySetInnerHTML={{__html:figureHtml}}/>
  <div className="body-copy" lang="en">
   {article.bodyParagraphs.map((paragraph,pIndex)=>{
    const paraSentences=sentences(paragraph) as string[];
    const items=paraSentences.length?paraSentences:[paragraph];
    return <p key={pIndex}>
     {items.map((sentence,sIndex)=>{
      const globalIdx=sentenceCursor++;
      const isSpoken=activeSentenceIndex===globalIdx;
      const tokens=sentence.split(WORD_SPLIT);
      return <Fragment key={sIndex}>
       {sIndex>0?' ':''}
       <span className={isSpoken?'sentence-span sentence-active':'sentence-span'}>
        {tokens.map((token,tIndex)=>{
         if(!token)return null;
         if(IS_WORD.test(token)&&token.length>=2){
          const isSelected=selectedWord&&selectedWord.toLowerCase()===token.toLowerCase();
          return <button
           key={tIndex}
           type="button"
           className={isSelected?'word-token word-token-active':'word-token'}
           onClick={e=>onWordClick(token,sentence,e.currentTarget)}
          >{token}</button>;
         }
         return <Fragment key={tIndex}>{token}</Fragment>;
        })}
       </span>
      </Fragment>;
     })}
    </p>;
   })}
  </div>
  {article.vocabulary.length>0&&<div className="vocabulary">
   {article.vocabulary.map(v=><details key={v.term}>
    <summary>{v.term} <span aria-hidden="true">＋</span></summary>
    <p><span lang="en">{v.definitionEn}</span><br/>{v.meaningZhHant}</p>
   </details>)}
  </div>}
  <div className="source-line">
   {article.sources.map((s,idx)=><Fragment key={s.url}>
    {idx>0?' · ':''}
    <a href={safeUrl(s.url)} target="_blank" rel="noopener noreferrer">{s.publisher} ↗</a>
   </Fragment>)}
   {article.correctionNote?' · 更正：'+article.correctionNote:''}
   {article.eventDate?' · Event: '+article.eventDate:''}
   {article.updateNote?' · Update: '+article.updateNote:''}
  </div>
 </div>;
}
