import {editionKeys} from '../../config/editions';
import {articleSchema} from '../schemas/edition';
import {reviewSchema} from '../schemas/editorial';
import {hash} from '../pipeline/state.mjs';
import type {WebJob} from './web-types';

// Editions are assembled only after all twelve articles pass. Accepted
// checkpoints already contain independently reviewed articles before then.
export function completedArticleCount(job:Pick<WebJob,'facts'|'editions'> & Partial<Pick<WebJob,'checkpoints'>>){
 let count=0;
 for(const fact of job.facts)for(const edition of editionKeys){
  if(job.editions.some(e=>e.edition===edition&&e.articles.some(a=>a.storyId===fact.story_id))){count++;continue;}
  const checkpoint=job.checkpoints?.[`${fact.story_id}:${edition}:accepted:0`];
  if(checkpoint?.status!=='success'||!checkpoint.output||checkpoint.outputHash!==hash(checkpoint.output))continue;
  const output=checkpoint.output as {article?:unknown;review?:unknown};
  const article=articleSchema.safeParse(output.article),review=reviewSchema.safeParse(output.review);
  if(article.success&&article.data.storyId===fact.story_id&&review.success&&review.data.factual_status==='pass'&&review.data.level_fit==='suitable'&&review.data.suitability==='pass'&&!review.data.issues.some(i=>i.severity!=='minor'))count++;
 }
 return count;
}
