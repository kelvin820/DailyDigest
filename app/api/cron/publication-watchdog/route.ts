import {equalSecret} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {startDaily,startPublishedPdfs,startStockPreparation} from '../../../../lib/editorial/background';
import {inspectPublicationWindow} from '../../../../lib/editorial/publication-watchdog';
import {sendPublicationAlert} from '../../../../lib/editorial/alerts';
import {taipeiDate} from '../../../../lib/content/metrics';
import {getRun} from 'workflow/api';
import {json} from '../../../../lib/api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(req:Request){
 const key=process.env.CRON_SECRET?.trim();if(!key||!equalSecret(req.headers.get('authorization')||'','Bearer '+key))return json({error:'UNAUTHORIZED'},401);
 try{const store=documentStore(),today=taipeiDate();const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Taipei',hour:'2-digit',hourCycle:'h23'}).format(new Date()));
 if(process.env.ENABLE_STORY_STOCK==='true'&&hour>=8&&hour<22)try{await startStockPreparation(today,Math.floor(hour/4));}catch{console.warn('story_stock_start_deferred');}
 const {upcoming:health,previous}=await inspectPublicationWindow(store,today,{runStatus:async id=>getRun(id).status,start:date=>startDaily(store,date),startPdfs:(id,fingerprint)=>startPublishedPdfs(store,id,fingerprint)});
  for(const state of [health,previous])if(state&&['blocked','missed_deadline'].includes(state.status)){
   console.error('daily_publication_health',{date:state.date,status:state.status,reason:state.reason});
   await sendPublicationAlert(store,{date:state.date,status:state.status as 'blocked'|'missed_deadline',reason:state.reason});
  }
  return json({date:health.date,status:health.status,reason:health.reason,attempts:health.attempts,...(previous?{previous:{date:previous.date,status:previous.status,reason:previous.reason}}:{})});
 }catch(e){if(e instanceof Error&&e.message==='WATCHDOG_ALREADY_RECOVERING')return json({status:'recovering'});throw e;}
}
