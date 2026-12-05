import {words,stats} from '../content/core.mjs';
import type {ArticleView,EditionView} from '../schemas/edition';
import {editions} from '../../config/editions';
// Internal reference only: explicitly NOT an official Taiwan/CEFR vocabulary list.
// No dictionary coverage percentage is used as a publication gate.
const basics=new Set(`a an the and or but so because if when while before after as at by for from in into of on out over to under up with without about
I you he she it we they me him her us them my your his its our their this that these those who what which where why how
am is are was were be been being do does did done have has had can could may might must will would shall should not no yes
all any both each every few many more most much some other another one two three four five six seven eight nine ten first last next new old
also only very too just even still now then today tomorrow yesterday day days week weeks month months year years time times
go goes went gone come comes came get gets got give gives gave take takes took make makes made see sees saw say says said tell tells told
know knows knew think thinks thought want wants need needs use uses used work works worked live lives lived look looks looked find finds found
help helps helped call calls called ask asks asked start starts started stop stops stopped put keep keeps kept let move moves moved play plays played
read reads reading write writes wrote learn learns learned open opens opened close closes closed try tries tried show shows showed
good better best bad big bigger small little long short high low hot warm cold fast slow easy hard different same important
people person child children boy girl man men woman women family friend friends home house school schools teacher student students
water air food milk bread rice book books story stories city town place places country countries world earth sun moon rain wind light
animal animals dog cat bird birds fish tree trees plant plants flower sea land room door hand hands eye eyes head body part parts
money number numbers way ways thing things job jobs name life group groups team teams says says there here than then well right left
able again already around away back down end enough far great happy large less like lot near never off often once own really run since through together until used usually walk working young zero`.toLowerCase().split(/\s+/));
export const wordListNotice='詞表待補：目前用內部基礎詞表，命中比例僅供參考，並非官方分級覆蓋率。';
export function articleQuality(article:ArticleView,issue:Pick<EditionView,'edition'|'readingRules'>){
 const body=article.bodyParagraphs.join(' '),s=stats(body),c=editions[issue.edition],rules=issue.readingRules??{min:c.min,max:c.max,avg:c.avg,maxSentence:c.sentenceMax};
 const tokens=words(body).map((w:string)=>w.toLowerCase()),known=tokens.filter((w:string)=>basics.has(w)).length;
 return {words:s.count,average:s.average,longest:s.max,rules,outsideWords:s.count<rules.min||s.count>rules.max,outsideAverage:s.average>rules.avg,outsideLongest:s.max>rules.maxSentence,
  basicHitRate:tokens.length?Math.round(100*known/tokens.length):0,vocabulary:article.vocabulary.map(v=>({term:v.term,status:v.term.trim().includes(' ')?'phrase':basics.has(v.term.toLowerCase())?'basic':'outside'}))};
}
