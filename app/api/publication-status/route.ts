import {z} from 'zod';
import {taipeiDate} from '../../../lib/content/metrics';
import {documentStore} from '../../../lib/editorial/web-store';
import {publicationStatus} from '../../../lib/editorial/publication-status';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 const parsed=z.iso.date().safeParse(new URL(request.url).searchParams.get('date')||taipeiDate());
 if(!parsed.success)return Response.json({error:'INVALID_DATE'},{status:400});
 try{return Response.json(await publicationStatus(documentStore(),parsed.data),{headers:{'Cache-Control':'public, max-age=30'}});}
 catch{return Response.json({status:'unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
