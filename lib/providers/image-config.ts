import {NVIDIA_IMAGE_MODELS,type NvidiaImageModel} from './image';
import {GOOGLE_IMAGE_MODELS,type GoogleImageModel} from './google';
const usable=(value?:string)=>!!value?.trim()&&value.trim()!=='[SENSITIVE]';
export function imageModelPriority(configured=process.env.NVIDIA_IMAGE_MODEL_PRIORITY,primary=(process.env.NVIDIA_IMAGE_MODEL||'').trim()||'black-forest-labs/flux.2-klein-4b'){
 const fallback=primary.trim()||'black-forest-labs/flux.2-klein-4b';
 const models=(configured?.trim()?configured.split(',').map(m=>m.trim()):[fallback]);
 if(!models.length||models.length>3||new Set(models).size!==models.length||models.some(m=>!NVIDIA_IMAGE_MODELS.includes(m as NvidiaImageModel)))throw Error('IMAGE_PRIORITY_CONFIG');
 return models as NvidiaImageModel[];
}
export function googleImageKey(env:Record<string,string|undefined>=process.env){
 const key=env.GEMINI_API_KEY?.trim()||env.GOOGLE_API_KEY?.trim()||'';
 return usable(key)?key:'';
}
export function googleImageFallbackModels(env:Record<string,string|undefined>=process.env):GoogleImageModel[]{
 if(env.IMAGE_GEMINI_FALLBACK?.trim().toLowerCase()==='false')return [];
 const configured=env.GOOGLE_IMAGE_MODEL?.trim();
 if(!configured)return ['gemini-3.1-flash-lite-image','gemini-3.1-flash-image'];
 if(!GOOGLE_IMAGE_MODELS.includes(configured as GoogleImageModel))throw Error('GOOGLE_IMAGE_MODEL_NOT_ALLOWED');
 return [configured as GoogleImageModel];
}
