import {sentences,containsTerm} from '../../lib/content/core.mjs';
export function fixtureQuestions(article){
 const body=article.bodyParagraphs.join(' '),lines=sentences(body),v=article.vocabulary[0],quote=lines.find(s=>containsTerm(s,v.term));
 return [
  {kind:'fact',question:'Which topic does the first sentence describe?',options:[article.headline,'A different report about sea travel','A story about a new school game','A report about a local art market'],answer:0,explanation:'The first sentence introduces the subject described in the headline.',evidenceQuote:lines[0]},
  {kind:'vocabulary',question:`What does "${v.term}" mean in this article?`,options:['a new name for an unrelated place',v.definitionEn,'a date later than the event','a person who did not join the event'],answer:1,explanation:`In this sentence, ${v.term} means ${v.definitionEn}.`,evidenceQuote:quote,term:v.term},
  {kind:'fact',question:'Which sentence is a detail stated in the article?',options:['The article says no one has studied this.','The story gives no plans or details.',lines.at(-1).slice(0,180),'The article is about an unrelated game.'],answer:2,explanation:'The final sentence explicitly gives this detail.',evidenceQuote:lines.at(-1)},
 ];
}
