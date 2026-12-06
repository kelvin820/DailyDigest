import {equalSecret} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {startWeeklyVocabulary} from '../../../../lib/editorial/background';
import {taipeiDate} from '../../../../lib/content/metrics';
import {json} from '../../../../lib/api';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const secret=process.env.CRON_SECRET?.trim();if(!secret||!equalSecret(request.headers.get('authorization')||'','Bearer '+secret))return json({error:'UNAUTHORIZED'},401);
 try{const date=taipeiDate();return json({date,runId:await startWeeklyVocabulary(documentStore(),date)});}
 catch{console.error('weekly_vocabulary_start_failed');return json({error:'WEEKLY_START_FAILED'},503);}
}
