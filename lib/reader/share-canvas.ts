import {editions} from '../../config/editions';
import type {ShareCard} from './sharing';

function lines(ctx:CanvasRenderingContext2D,text:string,width:number){
 const words=text.trim().split(/\s+/),result:string[]=[];let current='';
 for(const word of words){if(ctx.measureText(word).width>width){for(const char of word){if(ctx.measureText(current+char).width>width){result.push(current);current='';}current+=char;}}else{const next=current?current+' '+word:word;if(ctx.measureText(next).width>width&&current){result.push(current);current=word;}else current=next;}}
 if(current)result.push(current);return result;
}
function block(ctx:CanvasRenderingContext2D,text:string,x:number,y:number,width:number,size:number,maxLines:number,family:string,weight='400'){
 let fitted:string[]=[];
 const minimum=Math.min(size,14);
 for(;size>=minimum;size-=2){ctx.font=`${weight} ${size}px ${family}`;fitted=lines(ctx,text,width);if(fitted.length<=maxLines)break;}
 if(fitted.length>maxLines)throw Error('SHARE_TEXT_TOO_LONG');
 for(const line of fitted){ctx.fillText(line,x,y);y+=size*1.18;}return y;
}
let fonts:Promise<unknown>|undefined;
export async function drawShareCard(data:ShareCard){
 fonts??=(async()=>{const face=await new FontFace('DD Share TC','url(/fonts/NotoSansTC-Print.ttf)').load();document.fonts.add(face);await Promise.all([document.fonts.load('60px "DD Serif"'),document.fonts.load('30px "DD Sans"')]);})();
 try{await fonts;}catch{fonts=undefined;throw Error('SHARE_FONT_FAILED');}
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1080;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('SHARE_CANVAS_UNAVAILABLE');
 const conf=editions[data.edition],serif='"DD Serif", "DD Share TC", serif',sans='"DD Sans", "DD Share TC", sans-serif';
 ctx.fillStyle=conf.paper;ctx.fillRect(0,0,1080,1080);ctx.fillStyle='#20201e';ctx.strokeStyle='#20201e';ctx.textBaseline='top';
 const rule=(y:number,strong=false)=>{ctx.lineWidth=strong?3:1;ctx.beginPath();ctx.moveTo(64,y);ctx.lineTo(1016,y);ctx.stroke();};
 rule(58,true);ctx.font=`22px ${sans}`;ctx.fillText('THE WORLD, A LITTLE EVERY DAY.',64,81);ctx.fillText(data.date,840,81);
 ctx.font=`76px ${serif}`;ctx.fillText('DAILY DIGEST',64,135);rule(235);
 ctx.font=`25px ${sans}`;ctx.fillStyle=conf.accent;ctx.fillText(conf.label+' / '+conf.cefr,64,263);
 ctx.textAlign='right';ctx.fillText(data.completion?'READING JOURNAL':(data.category??'DAILY STORY').toUpperCase(),1016,263);ctx.textAlign='left';ctx.fillStyle='#20201e';
 if(data.completion){
  block(ctx,`我讀完了本期 ${data.completion.count} 篇英文新聞`,64,350,952,72,3,sans);
  ctx.font=`40px ${sans}`;ctx.fillText(`連續閱讀第 ${data.completion.streak} 天`,64,650);
  ctx.font=`36px ${serif}`;ctx.fillText('A little reading. A wider world.',64,740);
 }else{
  block(ctx,data.headline,64,340,952,82,4,serif);
  rule(780);
  if(data.word){
   ctx.fillStyle=conf.accent;block(ctx,data.word.term,64,814,952,40,1,sans,'600');
   ctx.fillStyle='#20201e';block(ctx,data.word.meaning,64,869,952,30,2,sans);
  }else{
   ctx.fillStyle=conf.accent;ctx.font=`30px ${serif}`;ctx.fillText('A little reading. A wider world.',64,826);
   ctx.fillStyle='#20201e';ctx.font=`24px ${sans}`;ctx.fillText('每三天四篇世界故事 · 三種英文程度',64,882);
  }
 }
 rule(967);ctx.font=`25px ${sans}`;ctx.fillText('Daily Digest by DayDay',64,990);
 ctx.textAlign='right';ctx.font=`18px ${sans}`;ctx.fillText(new URL(data.url).host,1016,995);ctx.textAlign='left';
 // The complete edition-specific link remains readable in the downloaded image.
 block(ctx,data.url,64,1029,952,16,2,sans);
 const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('SHARE_EXPORT_FAILED')),'image/png'));
 return blob;
}
export function downloadShareCard(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),30000);}
