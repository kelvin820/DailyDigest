import {newsSources,defaultNewsSettings} from '../lib/editorial/news-config';
import {collectNews,readNewsArticle} from '../lib/editorial/news';
const sourceIds=['bbc-headlines','bbc-business','guardian-business','focus-taiwan'];
for(const id of sourceIds){
 const found=await collectNews({...defaultNewsSettings,sourceIds:[id]});
 console.log(JSON.stringify({source:id,count:found.candidates.length,failures:found.failures,titles:found.candidates.slice(0,3).map(c=>({title:c.title,url:c.url,at:c.publishedAt}))}));
 const candidate=found.candidates[0];if(candidate)try{const read=await readNewsArticle(candidate);console.log(JSON.stringify({source:id,read:true,chars:read.text.length,excerpt:read.text.slice(0,160)}));}catch(e){console.log(JSON.stringify({source:id,read:false,error:e instanceof Error?e.message:'UNKNOWN'}));}
}
