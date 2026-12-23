import {NvidiaProvider,DEFAULT_NEMOTRON_MODEL,type BudgetPort,type GenerationRequest,type InvalidStructuredReply,type TextModelProvider} from './text';
import {GoogleProvider,GOOGLE_TEXT_MODELS} from './google';

export type TextProviderName='google'|'nvidia';
const usable=(value?:string)=>!!value?.trim()&&value.trim()!=='[SENSITIVE]';
export function textConfiguration(env:NodeJS.ProcessEnv=process.env){
 const primary:TextProviderName=['google','gemini'].includes(env.WEB_TEXT_PROVIDER??env.LLM_PROVIDER??'')?'google':'nvidia';
 const googleModel=env.GEMINI_MODEL?.trim()||env.GEMINI_FALLBACK_MODEL?.trim()||'gemini-3.6-flash';
 if(!GOOGLE_TEXT_MODELS.some(model=>model===googleModel))throw Error('GOOGLE_MODEL_NOT_ALLOWED');
 const keys={google:env.GEMINI_API_KEY?.trim()||env.GOOGLE_API_KEY?.trim(),nvidia:env.LLM_API_KEY?.trim()};
 return {primary,googleModel,nvidiaModel:env.NVIDIA_TEXT_MODEL?.trim()||DEFAULT_NEMOTRON_MODEL,keys};
}
export function textConfigured(){const route=textConfiguration();return usable(route.keys[route.primary]);}
export function textModel(task:'select'|'write'|'review'='write'){
 const route=textConfiguration(),configured=process.env[task==='select'?'SELECTOR_MODEL':task==='review'?'REVIEWER_MODEL':'WRITER_MODEL']?.trim();
 return route.primary==='google'?(configured&&GOOGLE_TEXT_MODELS.some(model=>model===configured)?configured:route.googleModel):(configured||route.nvidiaModel);
}
export type TextRoute={provider:TextProviderName;model:string;fallback:boolean};
export function createTextProvider(budgetFor:(provider:TextProviderName,model?:string)=>BudgetPort,options:{
 onInvalidReply?:(reply:InvalidStructuredReply)=>Promise<void>;onRoute?:(route:TextRoute)=>Promise<void>|void;forceFallback?:boolean;responseFormat?:'json_object'|'json_schema';
}={}):TextModelProvider{
 const config=textConfiguration(),backup:TextProviderName=config.primary==='google'?'nvidia':'google';
 return {cacheIdentity:JSON.stringify({contract:'routed-text-v1',primary:config.primary,googleModel:config.googleModel,nvidiaModel:config.nvidiaModel}),
  async generateStructured<T>(request:GenerationRequest<T>){
   const run=async(provider:TextProviderName,fallback:boolean)=>{
    if(!usable(config.keys[provider]))throw Error(provider==='google'?'GEMINI_NOT_CONFIGURED':'LLM_NOT_CONFIGURED');
    const model=provider==='google'?(GOOGLE_TEXT_MODELS.some(model=>model===request.model)?request.model:config.googleModel):(request.model.startsWith('gemini-')?config.nvidiaModel:request.model);
    await options.onRoute?.({provider,model,fallback});
    const settings={maxFormatRepairs:0,responseFormat:options.responseFormat??('json_schema' as const),onInvalidReply:options.onInvalidReply};
    const instance=provider==='google'?new GoogleProvider(config.keys.google!,budgetFor(provider,model),settings):new NvidiaProvider(config.keys.nvidia!,budgetFor(provider,model),options.onInvalidReply,settings);
    return instance.generateStructured({...request,model});
   };
   if(options.forceFallback&&usable(config.keys[backup]))return run(backup,true);
   try{return await run(config.primary,false);}catch(error){
    // Only explicit HTTP rejections can fail over within the same request.
    // Unknown network/5xx usage keeps the existing acknowledged recovery path.
    if(!(error instanceof Error)||!(/^(MODEL_HTTP_(?:400|401|402|403|404)|MODEL_RATE_LIMITED)$/.test(error.message))||!usable(config.keys[backup]))throw error;
    console.warn('text_provider_fallback',{primary:config.primary,backup,code:error.message});
    try{return await run(backup,true);}catch(backupError){console.warn('text_provider_fallback_failed',{provider:backup,code:backupError instanceof Error&&/^[A-Z0-9_]+$/.test(backupError.message)?backupError.message:'MODEL_FAILED'});throw error;}
   }
  }};
}
