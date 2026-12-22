import test from 'node:test';
import assert from 'node:assert/strict';
import {imageModelPriority,googleImageFallbackModels} from '../lib/providers/image-config';
test('image routing preserves explicit model order, trims primary env values, and rejects unsupported or duplicate priorities',()=>{
 const primary='black-forest-labs/flux.2-klein-4b';assert.deepEqual(imageModelPriority('',primary),[primary]);
 assert.deepEqual(imageModelPriority('','  '+primary+'\r\n'),[primary]);
 assert.deepEqual(imageModelPriority(primary+',stabilityai/stable-diffusion-3-medium,stabilityai/stable-diffusion-xl'),[primary,'stabilityai/stable-diffusion-3-medium','stabilityai/stable-diffusion-xl']);
 for(const config of ['unknown',primary+','+primary,primary+',',primary+',stabilityai/stable-diffusion-3-medium,stabilityai/stable-diffusion-xl,black-forest-labs/flux-3-image-klein'])assert.throws(()=>imageModelPriority(config),/PRIORITY_CONFIG/);
 assert.deepEqual(googleImageFallbackModels({}),['gemini-3.1-flash-lite-image','gemini-3.1-flash-image']);
 assert.deepEqual(googleImageFallbackModels({IMAGE_GEMINI_FALLBACK:'false'}),[]);
 assert.deepEqual(googleImageFallbackModels({GOOGLE_IMAGE_MODEL:'gemini-3.1-flash-image'}),['gemini-3.1-flash-image']);
 assert.throws(()=>googleImageFallbackModels({GOOGLE_IMAGE_MODEL:'unknown'}),/GOOGLE_IMAGE_MODEL_NOT_ALLOWED/);
});
