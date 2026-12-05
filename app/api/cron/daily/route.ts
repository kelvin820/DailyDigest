import {equalSecret} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {startDaily,startWeeklyVocabulary} from '../../../../lib/editorial/background';
import {taipeiDate} from '../../../../lib/content/metrics';
import {json} from '../../../../lib/api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(req:Request){
 const key=process.env.CRON_SECRET?.trim();if(!key||!equalSecret(req.headers.get('authorization')||'','Bearer '+key))return json({error:'UNAUTHORIZED'},401);
 const date=taipeiDate(),store=documentStore();
 const [daily,weekly]=await Promise.allSettled([startDaily(store,date),startWeeklyVocabulary(store,date)]);
 if(weekly.status==='rejected')console.error('weekly_vocabulary_start_failed');
 if(daily.status==='rejected')throw daily.reason;
 return json({date,runId:daily.value,weeklyRunId:weekly.status==='fulfilled'?weekly.value:null,...(weekly.status==='rejected'?{weeklyError:'WEEKLY_START_FAILED'}:{})});
}
