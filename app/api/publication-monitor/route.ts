import {taipeiDate} from '../../../lib/content/metrics';
import {documentStore} from '../../../lib/editorial/web-store';
import {monitorPublication} from '../../../lib/editorial/publication-monitor';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(){
 try{
  const now=Date.now(),result=await monitorPublication(documentStore(),taipeiDate(new Date(now)),now);
  return Response.json(result,{status:result.healthy?200:503,headers:{'Cache-Control':'no-store'}});
 }catch{return Response.json({healthy:false,reason:'publication_status_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
