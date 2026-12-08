import type {WebRelease} from './web-types';

// Only a completed public release may grant access. Never infer publication
// from an asset record, a job status, or a caller-provided storage path.
export function publishedWebImagePath(release:WebRelease|null,id:string){
 if(!/^[a-f0-9]{64}$/.test(id)||!release||!['web_manual','scheduled_auto'].includes(release.approvalMethod)||release.editions.length!==3)return null;
 const found=release.editions.some(issue=>!issue.reviewCopy&&!issue.isDemo&&issue.articles.some(a=>a.image.assetId===id&&a.image.rendition?.webPath===`/api/editorial/assets/${id}/web`));
 // Generated web images have used this content-addressed storage key since
 // the original pipeline. Print files and private previews keep their route.
 return found?`web-assets/${id}-web.webp`:null;
}
