import {z} from 'zod';
import {equalSecret} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {startWeeklyVocabulary} from '../../../../lib/editorial/background';
import {sundayOnDate} from '../../../../lib/reader/weekly-vocabulary';
import {taipeiDate} from '../../../../lib/content/metrics';
import {json} from '../../../../lib/api';
const input=z.object({date:z.iso.date(),attempt:z.number().int().min(0).max(9).default(0)}).strict();
export async function POST(request:Request){
 const secret=process.env.CRON_SECRET?.trim();if(!secret||!equalSecret(request.headers.get('authorization')||'','Bearer '+secret))return json({error:'UNAUTHORIZED'},401);
 try{const parsed=input.safeParse(await request.json());if(!parsed.success||!sundayOnDate(parsed.data.date)||parsed.data.date>taipeiDate())return json({error:'INVALID_WEEKLY_QUERY'},400);
  return json({runId:await startWeeklyVocabulary(documentStore(),parsed.data.date,parsed.data.attempt)},202);
 }catch{return json({error:'WEEKLY_START_FAILED'},503);}
}
