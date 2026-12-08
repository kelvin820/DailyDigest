import Link from 'next/link';
import {login,loginWithGoogle} from './actions';
import {accountsEnabled,authTestOnly,googleLoginEnabled} from '../../lib/auth/config';
import {SiteFooter} from '../../components/SiteFooter';
export const dynamic='force-dynamic';
export const metadata={title:'登入｜Daily Digest by DayDay',robots:{index:false,follow:false}};
export default async function Login({searchParams}:{searchParams:Promise<{message?:string;sent?:string;next?:string}>}){
 const p=await searchParams,google=accountsEnabled()&&googleLoginEnabled();
 return <main className="panel account-room"><Link href="/">← 返回閱讀</Link><h1 className="account-product"><span className="site-wordmark">Daily Digest</span></h1><h2>登入</h2><p>免設網站密碼，登入後把閱讀紀錄帶到每一台裝置。首次登入會建立免費帳號。</p>
 <p>免費帳號可閱讀最近 7 天的期刊，並同步閱讀紀錄、收藏單字與測驗進度。</p>
 {authTestOnly()&&<p>目前為內部測試，僅開放指定帳號登入。</p>}
 {google&&<form action={loginWithGoogle} className="google-login-form"><input type="hidden" name="next" value={p.next||'/account'}/><button type="submit" className="google-login-button">使用 Google 登入</button><p>選擇你的 Google 帳號即可繼續，不需等待登入信。</p></form>}
 {!accountsEnabled()?<p>帳號功能正在準備，稍後開放。</p>:<details className="email-login" open={!google||!!p.sent}><summary>{google?'改用電子郵件登入':'電子郵件登入'}</summary>{p.sent?<p role="status">登入信已寄出，請檢查收件匣與垃圾郵件。請在這個瀏覽器開啟連結；連結只可使用一次。</p>:
 <form action={login}><label>電子郵件<input type="email" name="email" required autoComplete="email" maxLength={254}/></label><input type="hidden" name="next" value={p.next||'/account'}/><label className="login-trap" aria-hidden="true">Website<input name="website" tabIndex={-1} autoComplete="off"/></label><button type="submit">寄送登入連結</button></form>}</details>}
 {p.message&&<p role="status">{p.message}</p>}<p>帳號目前僅供內部測試。繼續前可先閱讀<Link href="/privacy">隱私說明</Link>與<Link href="/terms">使用說明</Link>。</p><p><Link href="/">繼續以訪客閱讀最新一期 →</Link></p><SiteFooter/></main>;
}
