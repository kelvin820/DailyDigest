import {createHash} from 'node:crypto';
import type {NewsCandidate} from './news-config';
export type NewsAttention={eventKey:string;publisherCount:number;publishers:string[];importance:number;homepageCount:number;score:number};
export function attentionFor(members:NewsCandidate[],importance:number,now=Date.now()):NewsAttention{
 const publisher=(c:NewsCandidate)=>['Science News','Science News Explores'].includes(c.publisher)?'Society for Science':c.publisher;
 const publishers=[...new Set(members.map(publisher))].sort();
 const homepages=new Set(members.filter(c=>c.headline&&(c.headline.rank<5)).map(publisher));
 const homepage=members.some(c=>c.headline?.desk==='world'&&c.headline.rank<5)?20:homepages.size?15:0;
 const newest=Math.max(...members.map(c=>Date.parse(c.publishedAt))),hours=Math.max(0,(now-newest)/3600000);
 const recency=hours<=12?10:hours<=24?7:hours<=48?4:0;
 const impact=Math.max(0,Math.min(5,importance));
 return {eventKey:'attention-'+createHash('sha256').update([...new Set(members.map(c=>c.id))].sort().join(':')).digest('hex').slice(0,24),publisherCount:publishers.length,publishers,importance:impact,homepageCount:homepages.size,score:Math.min(40,Math.max(0,publishers.length-1)*12)+impact*6+homepage+recency};
}
