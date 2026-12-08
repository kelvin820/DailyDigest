import {renderArticle} from '../lib/render.mjs';import type {ArticleView} from '../lib/schemas/edition';
// The shared renderer escapes all content fields and permits only HTTPS links.
export function ArticleContent({article,print=false,issueDate,imagePriority}:{article:ArticleView;print?:boolean;issueDate?:string;imagePriority?:boolean}){return <div dangerouslySetInnerHTML={{__html:renderArticle(article,print,{issueDate,imagePriority})}}/>}
