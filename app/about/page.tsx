import Link from 'next/link';
import {InfoPage} from '../../components/InfoPage';
export const metadata={title:'關於｜Daily Digest by DayDay'};
export default function About(){return <InfoPage title={<>關於 <span className="site-wordmark">Daily Digest</span></>}>
 <p>Daily Digest 是 DayDay 製作的英文閱讀刊物。我們從新聞、故事與新發現中選題，以四篇故事，陪你每天認識一點世界。</p>
 <h2>同一個世界，三種閱讀程度</h2><p>國小、國中與高中版本分別提供較容易、適中與較進階的英文，搭配生詞解釋、閱讀測驗與 AI 插畫。程度標示供選讀參考，並非語言能力認證。</p>
 <h2>讀、聽，也可以印下來</h2><p>每篇可放大閱讀、朗讀、收藏單字與作答；本期提供彩色及省墨 PDF，出刊日曆也可列印每週生詞。朗讀與分享功能依瀏覽器、裝置支援情況提供。</p>
 <h2>你的閱讀紀錄</h2><p>訪客使用一位本機讀者，紀錄留在目前瀏覽器。帳號功能目前僅供內部測試；完成驗證後可同步瀏覽、閱讀、收藏與測驗進度。正式公開時間另行公告。</p>
 <p>規劃中的免費帳號可讀最近 7 天，付費會員可讀全部歷史期刊。目前尚未開放付費訂閱。</p>
 <h2>來源與創作</h2><p>文章由先進的人工智慧模型，協助改寫原始文章，使其難度符合不同年齡層閱讀，並經系統仔細檢查但仍可能有錯誤；不代表每篇均經人工逐字核對。插畫是依故事創作的概念圖精心生成，不是事件真實照片。各篇保留來源，方便查閱原始報導。</p>
 <p><Link href="/">開始今日閱讀 →</Link></p>
 </InfoPage>;}
