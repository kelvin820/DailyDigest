import {z} from 'zod';
import {json,apiError} from '../../../../lib/api';
import {requireReader} from '../../../../lib/reader/access';
import {serviceDatabase} from '../../../../lib/editorial/web-store';
import {editorOrigin} from '../../../../lib/editorial/web-auth';
import {operationSchema,validRecord,type Operation} from '../../../../lib/reader/account-records';
export const dynamic='force-dynamic';
export async function GET(){
 try{
 const account=await requireReader(),db=serviceDatabase(),records:Operation[]=[];
 for(let from=0;from<50000;from+=1000){
  const {data,error}=await db.from('reader_records').select('record_key,value,changed_at,op_id').eq('user_id',account.id).order('record_key').range(from,from+999);
  if(error)throw Error('ACCOUNT_UNAVAILABLE');
  for(const r of data??[])records.push(operationSchema.parse({key:r.record_key,value:r.value,changed_at:new Date(r.changed_at).toISOString(),op_id:r.op_id}));
  if((data?.length??0)<1000)return json({ownerId:account.id,plan:account.plan,records});
 }
 throw Error('ACCOUNT_RECORD_LIMIT');
 }catch(error){return apiError(error);}
}
export async function POST(request:Request){
 try{
 editorOrigin(request);const account=await requireReader(),text=await request.text();
 if(text.length>500000)return json({error:'PAYLOAD_TOO_LARGE'},413);
 const input=z.object({ownerId:z.uuid(),operations:z.array(operationSchema).max(200)}).strict().parse(JSON.parse(text));
 if(input.ownerId!==account.id)throw Error('FORBIDDEN');
 if(new Set(input.operations.map(o=>o.key)).size!==input.operations.length||input.operations.some(o=>!validRecord(o.key,o.value)||JSON.stringify(o.value).length>24000))return json({error:'INVALID_RECORD'},422);
 const operations=input.operations.map(o=>({...o,changed_at:new Date(Math.min(Date.parse(o.changed_at),Date.now())).toISOString()}));
 const {error}=await serviceDatabase().rpc('reader_sync_apply',{owner_id:account.id,operations});
 if(error)throw Error('ACCOUNT_UNAVAILABLE');
 return json({ownerId:account.id,accepted:operations.map(o=>o.op_id)});
 }catch(error){return apiError(error);}
}
