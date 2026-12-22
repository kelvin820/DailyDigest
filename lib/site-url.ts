import type {ArticleView} from './schemas/edition';

export function siteUrl(env:Record<string,string|undefined>=process.env){
 const explicit=env.APP_URL?.trim();
 if(explicit&&/^https?:\/\//.test(explicit))return explicit.replace(/\/+$/,'');
 const prodHost=env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
 if(prodHost)return 'https://'+prodHost.replace(/^https?:\/\//,'').replace(/\/+$/,'');
 return 'https://dailydigest.win';
}

export function articleOgImage(article:Pick<ArticleView,'image'>,issueDate:string){
 const path=article.image.rendition?.webPath;
 if(article.image.kind==='icon'||!path)return null;
 const match=/^\/api\/editorial\/assets\/([a-f0-9]{64})\/web$/.exec(path);
 const url=match&&/^\d{4}-\d{2}-\d{2}$/.test(issueDate)?`/api/issues/${issueDate}/images/${match[1]}`:path.startsWith('/')?path:null;
 if(!url)return null;
 return {
  url,
  width:article.image.rendition?.width,
  height:article.image.rendition?.height,
  alt:article.image.alt,
 };
}

export function articleExcerpt(article:Pick<ArticleView,'bodyParagraphs'>,max=155){
 const text=article.bodyParagraphs.join(' ').replace(/\s+/g,' ').trim();
 return text.length>max?text.slice(0,max-1).trimEnd()+'…':text;
}
