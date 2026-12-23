import {z} from 'zod';
import {equalSecret} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {startPublishedMedia} from '../../../../lib/editorial/background';
import {taipeiDate} from '../../../../lib/content/metrics';
import {json} from '../../../../lib/api';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;

export async function POST(req:Request){
 const key=process.env.CRON_SECRET?.trim();
 if(!key||!equalSecret(req.headers.get('authorization')||'','Bearer '+key))return json({error:'UNAUTHORIZED'},401);
 const url=new URL(req.url);
 const rawDate=url.searchParams.get('date')||taipeiDate();
 const parsed=z.iso.date().safeParse(rawDate);
 if(!parsed.success)return json({error:'INVALID_DATE'},400);
 const attempt=Number(url.searchParams.get('attempt')||'0')||0;
 const runId=await startPublishedMedia(documentStore(),parsed.data,attempt);
 return json({date:parsed.data,runId});
}
