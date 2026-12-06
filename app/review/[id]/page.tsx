import {readingMode} from '../../../lib/reader/mode.mjs';
import {readerReviewGuard} from '../../../lib/reader/editor-page';
import {pageMember} from '../../../lib/auth/server';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {packetById,packetCanRelease,publicationCatalog,reviewPackets} from '../../../lib/publications/catalog';
import {sourceChoices} from '../../../lib/editorial/library';
import {PacketRelease} from '../../../components/PacketRelease';
import {ReviewEdition} from '../../../components/ReviewEdition';
export const dynamic='force-dynamic';
export default async function Review({params}:{params:Promise<{id:string}>}){
 await readerReviewGuard();
 if(readingMode()==='published')await pageMember(true);
 const {id}=await params,packet=packetById(id);if(!packet)notFound();
 const release=publicationCatalog.releases.find(r=>r.packetId===id),ready=packetCanRelease(packet);
 return <main className="review-room"><nav className="utility"><Link href="/">← 返回閱讀</Link><Link href="/review">所有審核版本</Link><Link href="/issues">已出刊日曆</Link></nav><header><p className="eyebrow">DAYDAY EDITORIAL</p><h1>出刊審查</h1><p>{packet.issueDate} · 四則故事 · 三種閱讀程度</p><p className={'review-status '+(release?'released':'')}>{release?'已發布':ready?'待你審閱':'待修訂'}</p></header><section className="review-summary"><h2>發布前確認</h2><p>請核對三版的事實、難度、學習單字、圖片與六份 PDF，也請判斷趣味性、資訊性與可讀性。首頁會保留目前刊物，直到你在編輯室核准新版本。</p><p>模型複核：{packet.reviews.filter(r=>r.publish_recommendation==='pass').length} / 12 通過 · 圖片與 PDF 已完成檔案檢查</p>{release?<><p><Link href={'/issues/'+packet.issueDate}>開啟已發布刊物 →</Link></p>{ready&&<PacketRelease packetId={packet.id} fingerprint={packet.fingerprint}/>}</>:ready?<><PacketRelease packetId={packet.id} fingerprint={packet.fingerprint}/></>:<p>模型仍有修訂項目，請完成修訂與複核後再發布。</p>}</section><ReviewEdition choices={sourceChoices(packet.issueDate)} packet={packet} pdfPaths={release?.pdfPaths||packet.pdfPaths}/><details className="review-records"><summary>來源與審稿紀錄</summary><p>以下保留模型原始意見；系統未查詢 Cambridge 或其他詞庫，模型對單一詞語等級的推測不視為認證。</p><p>文字：NVIDIA Nemotron · {packet.production.totalModelCalls} 次呼叫、{packet.production.totalTokens.toLocaleString()} tokens。API 價格尚未確認。</p><p>來源摘錄快照：{packet.production.sourceSnapshots||0} 份；開發代理校稿：{packet.production.editorCorrections||0} 次。模型原稿與原始回覆另存於製作紀錄。</p>{release&&<p>發布方式：{release.approvalMethod==='developer_test_release'?'歷史開發試發，未記錄逐篇人工核准':'GitHub 手動審閱核准'} · {release.approvedBy}。{release.humanReviewCompleted?'已記錄人工審閱。':'未宣稱使用者已逐篇人工審閱。'}</p>}{packet.facts.map(f=><section key={f.story_id}><h3>{f.sources[0].publisher} · {packet.editions[0].articles.find(a=>a.storyId===f.story_id)?.headline}</h3><a href={f.sources[0].url} target="_blank" rel="noopener noreferrer">閱讀原始來源 ↗</a>{f.uncertainties.map(u=><p key={u}>{u}</p>)}{packet.reviews.filter(r=>r.storyId===f.story_id).map(r=><p key={r.edition}>{r.edition}：{r.publish_recommendation}{r.issues.map(i=>' · '+i.reason).join('')}</p>)}</section>)}</details>{reviewPackets().length>1&&<nav className="review-history" aria-label="其他審查版本">{reviewPackets().filter(p=>p.id!==id).map(p=><Link key={p.id} href={'/review/'+p.id}>{p.issueDate} · 第 {p.revision} 版</Link>)}</nav>}</main>;
}
