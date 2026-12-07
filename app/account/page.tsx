import Link from 'next/link';
import {readerAccount} from '../../lib/reader/access';
import {accountsEnabled} from '../../lib/auth/config';
import {logout} from '../login/actions';
import {AccountSync} from '../../components/AccountSync';
import {RecentReading} from '../../components/RecentReading';
import {SiteFooter} from '../../components/SiteFooter';
import {editorOwner} from '../../lib/auth/editor-owner';
export const dynamic='force-dynamic';
export const metadata={title:'我的帳號｜Daily Digest by DayDay',robots:{index:false,follow:false}};
export default async function Account({searchParams}:{searchParams:Promise<{locked?:string;message?:string;next?:string}>}){
 const account=await readerAccount(),p=await searchParams,owner=account.id?await editorOwner():null;
 return <main className="panel account-room"><nav><Link href="/">← 返回閱讀</Link> · <Link href="/issues">出刊日曆</Link></nav><h1 className="account-product"><span className="site-wordmark">Daily Digest</span></h1><h2>我的帳號</h2>
 {p.locked&&<p role="status">{account.id?'這一期需要付費會員資格。':'登入免費帳號可閱讀最近 7 天的期刊；更早的期刊需要付費會員資格。'}</p>}
 {account.id?<><p>{account.email}</p><p>目前資格：{account.plan==='admin'?'管理員':account.plan==='paid'?'付費會員 · 完整歷史期刊':'免費帳號 · 最近 7 天'}</p><AccountSync scope={'account:'+account.id} allowImport/><form action={logout}><button type="submit">登出這個裝置</button></form></>:
 <><p>目前為訪客，閱讀最新一期。紀錄只保留在此瀏覽器的一位本機讀者中。</p><Link className="account-link" href={'/login?next='+encodeURIComponent(p.next||'/account')}>{accountsEnabled()?'註冊／登入免費帳號':'帳號功能準備中'}</Link></>}
 <RecentReading scope={account.id?'account:'+account.id:'preview'}/>
 {owner&&<section className="account-management" aria-label="網站管理"><h2>網站管理</h2><p>此入口僅對你的站主帳號顯示。進入編輯室後仍需管理密碼確認。</p><Link href="/editor" prefetch={false}>進入編輯室 →</Link></section>}
 <h2>閱讀方案</h2><ul><li>訪客：最新一期，紀錄留在此瀏覽器。</li><li>免費帳號：最近 7 天，跨裝置同步閱讀與收藏。</li><li>付費會員：所有已出刊期刊，跨裝置同步。</li></ul><p>最近 7 天依台北日期計算，包含今天與前 6 天。若最新一期較早，仍可閱讀最新一期。</p><p>帳號目前僅供內部測試；付費訂閱尚未開放購買。付款功能開放後會在這裡提供方案與價格。</p>{p.message&&<p role="status">{p.message}</p>}<SiteFooter/></main>;
}
