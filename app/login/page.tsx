import Link from 'next/link';
import {login} from './actions';
import {accountsEnabled,authTestOnly} from '../../lib/auth/config';
import {SiteFooter} from '../../components/SiteFooter';
export const dynamic='force-dynamic';
export const metadata={title:'登入｜Daily Digest by DayDay',robots:{index:false,follow:false}};
export default async function Login({searchParams}:{searchParams:Promise<{message?:string;sent?:string;next?:string}>}){
 const p=await searchParams;
 return <main className="panel account-room"><Link href="/">← 返回閱讀</Link><h1 className="account-product"><span className="site-wordmark">Daily Digest</span></h1><h2>登入</h2><p>首次登入會建立免費帳號。免設密碼，透過電子郵件連結登入。</p>
 <p>免費帳號可閱讀最近 7 天的期刊，並同步閱讀紀錄、收藏單字與測驗進度。</p>
 {authTestOnly()&&<p>目前為內部測試，僅開放指定帳號登入。</p>}
 {!accountsEnabled()?<p>帳號功能正在準備，稍後開放。</p>:p.sent?<p role="status">登入信已寄出，請檢查收件匣與垃圾郵件。請在這個瀏覽器開啟連結；連結只可使用一次。</p>:
 <form action={login}><label>電子郵件<input type="email" name="email" required autoComplete="email" maxLength={254}/></label><input type="hidden" name="next" value={p.next||'/account'}/><label className="login-trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label><button type="submit">寄送登入連結</button></form>}
 {p.message&&<p role="status">{p.message}</p>}<p>帳號目前僅供內部測試。寄信前可先閱讀<Link href="/privacy">隱私說明</Link>與<Link href="/terms">使用說明</Link>。</p><p><Link href="/">繼續以訪客閱讀最新一期 →</Link></p><SiteFooter/></main>;
}
