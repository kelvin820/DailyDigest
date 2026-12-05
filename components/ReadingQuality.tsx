import {articleQuality,wordListNotice} from '../lib/learning/quality';
import type {ArticleView,EditionView} from '../lib/schemas/edition';
export function ReadingQuality({article,issue}:{article:ArticleView;issue:Pick<EditionView,'edition'|'readingRules'>}){
 const result=articleQuality(article,issue);
 return <section className="reading-quality"><h3>分級檢查</h3><dl><div className={result.outsideWords?'quality-reminder':''}><dt>詞數</dt><dd>{result.words}（目標 {result.rules.min}–{result.rules.max}）</dd></div><div className={result.outsideAverage?'quality-reminder':''}><dt>平均句長</dt><dd>{result.average.toFixed(1)}（≤ {result.rules.avg}）</dd></div><div className={result.outsideLongest?'quality-reminder':''}><dt>最長句</dt><dd>{result.longest}（≤ {result.rules.maxSentence}）</dd></div></dl>
 <p className="review-help">依本稿的程度快照計算；紅字是修訂提醒，不會只因數字超標自動重寫或截短文章。</p>
 <p className="review-help">{wordListNotice} 基礎詞表命中：{result.basicHitRate}%。</p><ul>{result.vocabulary.map(v=><li key={v.term}><b lang="en">{v.term}</b>：{v.status==='basic'?'在基礎詞表內，建議檢查學習價值':v.status==='phrase'?'片語，需人工確認語境與程度':'基礎詞表外，仍須人工確認程度'}</li>)}</ul>
 </section>;
}
