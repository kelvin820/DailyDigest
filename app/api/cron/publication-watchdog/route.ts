import {equalSecret} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {startDaily,startPublishedPdfs} from '../../../../lib/editorial/background';
import {inspectPublication} from '../../../../lib/editorial/publication-watchdog';
import {taipeiDate} from '../../../../lib/content/metrics';
import {getRun} from 'workflow/api';
import {json} from '../../../../lib/api';
import {nextPublicationDate} from '../../../../config/publication-cadence.mjs';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(req:Request){
 const key=process.env.CRON_SECRET?.trim();if(!key||!equalSecret(req.headers.get('authorization')||'','Bearer '+key))return json({error:'UNAUTHORIZED'},401);
 try{const store=documentStore(),health=await inspectPublication(store,nextPublicationDate(taipeiDate()),{runStatus:async id=>getRun(id).status,start:date=>startDaily(store,date),startPdfs:(id,fingerprint)=>startPublishedPdfs(store,id,fingerprint)});
  if(['blocked','missed_deadline'].includes(health.status))console.error('daily_publication_health',{date:health.date,status:health.status,reason:health.reason});
  return json({date:health.date,status:health.status,reason:health.reason,attempts:health.attempts});
 }catch(e){if(e instanceof Error&&e.message==='WATCHDOG_ALREADY_RECOVERING')return json({status:'recovering'});throw e;}
}
