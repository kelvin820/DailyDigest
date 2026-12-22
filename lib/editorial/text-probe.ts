import {z} from 'zod';
import {WEB_PREFIX,changeDocument,type DocumentStore} from './web-store';
import {webBudget} from './web-budget';
import {createTextProvider,textModel,type TextRoute} from '../providers/routed-text';
import {taipeiDate} from '../content/metrics';

type Probe={version:number;status:'pending'|'ready'|'failed';route?:TextRoute;calls:number;inputTokens:number;outputTokens:number;error?:string};
// Owner-started Workflow: one tiny request per receipt, three receipts per day,
// no retries. Production Secrets stay in the server environment.
export async function probeTextProvider(store:DocumentStore,id:string){
 z.uuid().parse(id);const key=WEB_PREFIX+'text-probe:'+id,old=await store.get<Probe>(key);
 if(old)return old;
 const entry:Probe={version:1,status:'pending',calls:0,inputTokens:0,outputTokens:0};
 if(!await store.create(key,entry))throw Error('PROBE_ALREADY_STARTED');
 try{
  await changeDocument(store,WEB_PREFIX+'text-probe-limit:'+taipeiDate(),()=>({version:0,calls:0}),value=>{if(value.calls>=3)throw Error('PROBE_DAILY_LIMIT');value.calls++;});
  const provider=createTextProvider((name,model)=>webBudget(store,'text-probe:'+id,async(input,output)=>{entry.calls++;entry.inputTokens+=input;entry.outputTokens+=output;},undefined,undefined,name,model),{onRoute:route=>{entry.route=route;}});
  await provider.generateStructured({task:'facts',system:'Return the JSON object {"ok":true}. This is a connectivity and structured-output check; no research or commentary.',data:{},schema:z.object({ok:z.literal(true)}).strict(),model:textModel('write'),timeoutMs:20000,maxOutputTokens:64});
  entry.status='ready';
 }catch(error){entry.status='failed';entry.error=error instanceof Error&&/^[A-Z0-9_]+$/.test(error.message)?error.message:'PROBE_FAILED';}
 if(!await store.compare(key,1,{...entry,version:2}))throw Error('PROBE_SAVE_FAILED');
 return {...entry,version:2};
}
