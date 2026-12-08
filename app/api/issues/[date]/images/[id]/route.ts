import {webRelease} from '../../../../../../lib/editorial/web-public';
import {publishedWebImagePath} from '../../../../../../lib/editorial/published-images';
import {serviceDatabase} from '../../../../../../lib/editorial/web-store';
import {webError} from '../../../../../../lib/editorial/web-api';

export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(_request:Request,{params}:{params:Promise<{date:string;id:string}>}){
 try{
  const {date,id}=await params;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^[a-f0-9]{64}$/.test(id))throw Error('NOT_FOUND');
  const path=publishedWebImagePath(await webRelease(date),id);if(!path)throw Error('NOT_FOUND');
  const {data,error}=await serviceDatabase().storage.from('issue-files').download(path);
  if(error||!data)throw Error('IMAGE_STORAGE_FAILED');
  return new Response(data,{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=3600, s-maxage=3600, stale-while-revalidate=60'}});
 }catch(error){const response=webError(error);response.headers.set('Cache-Control','private, no-store');return response;}
}
