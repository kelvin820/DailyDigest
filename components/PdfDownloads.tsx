'use client';
import {useEffect,useState} from 'react';
import {ArrowDownToLine} from 'lucide-react';
import type {Edition} from '../config/editions';

export function PdfDownloads({date,edition,preview,compact=false}:{date:string;edition:Edition;preview:boolean;compact?:boolean}){
 const [files,setFiles]=useState<{date:string;available:{edition:string;mode:string}[]}|null>(null);
 useEffect(()=>{
  if(preview)return;
  let active=true,timer:ReturnType<typeof setTimeout>;let checks=0;
  async function load(){try{
   const r=await fetch('/api/publication-status?date='+date);if(!r.ok)return;
   const state=await r.json();if(!active)return;
   if(state.status!=='published'||!Array.isArray(state.availablePdfs)){
    const available=await Promise.all(['color','ink'].map(async mode=>{try{const file=await fetch('/api/issues/'+date+'/pdf?edition='+edition+'&mode='+mode,{method:'HEAD'});return file.ok&&file.headers.get('content-type')?.includes('application/pdf')?{edition,mode}:null;}catch{return null;}}));
    if(active)setFiles({date,available:available.filter(file=>file!==null)});return;
   }
   setFiles({date,available:state.availablePdfs});
   if(state.pdfStatus==='pending'&&checks++<5)timer=setTimeout(load,15000);
  }catch{/* The download endpoint also explains unavailable files. */}}
  void load();return()=>{active=false;clearTimeout(timer);};
 },[date,edition,preview]);
 const available=files?.date===date?files.available:null;
 const ready=(mode:string)=>preview||!!available?.some(f=>f.edition===edition&&f.mode===mode);
 if(compact){
  return <details className="pdf-menu">
   <summary aria-label="下載本期列印 PDF"><ArrowDownToLine size={14} aria-hidden="true"/><span>PDF</span></summary>
   <div className="pdf-menu-panel">
    {ready('color')&&<a className="print-current" href={'/api/issues/'+date+'/pdf?edition='+edition+'&mode=color'}><ArrowDownToLine size={14} aria-hidden="true"/> 彩色列印版 PDF</a>}
    {ready('ink')&&<a href={'/api/issues/'+date+'/pdf?edition='+edition+'&mode=ink'}>省墨黑白版 PDF ↗</a>}
    {(!ready('color')||!ready('ink'))&&<p role="status">PDF 製作中，可先閱讀線上文章。</p>}
   </div>
  </details>;
 }
 return <div className="downloads">
  {ready('color')&&<a className="print-current" href={'/api/issues/'+date+'/pdf?edition='+edition+'&mode=color'}><ArrowDownToLine size={16} aria-hidden="true"/>列印閱讀 · 彩色 PDF</a>}
  {ready('ink')&&<a href={'/api/issues/'+date+'/pdf?edition='+edition+'&mode=ink'}>省墨版 ↗</a>}
  {(!ready('color')||!ready('ink'))&&<p role="status">部分 PDF 尚未完成，可先閱讀線上文章。</p>}
 </div>;
}
