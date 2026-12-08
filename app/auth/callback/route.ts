import {NextResponse} from 'next/server';
import {supabase} from '../../../lib/auth/server';
import {safeNext,accountsEnabled,authSiteOrigin,authUserAllowed} from '../../../lib/auth/config';
import {cookies} from 'next/headers';
export async function GET(request:Request){
 const url=new URL(request.url),origin=authSiteOrigin(request.url),code=url.searchParams.get('code'),token=url.searchParams.get('token_hash'),google=url.searchParams.get('method')==='google';
 let message=google?'Google 登入未完成，請重新選擇帳號再試。':'登入連結無效或已過期，請重新寄送。';
 if(google&&url.searchParams.get('error')==='access_denied')message='你已取消 Google 登入，可重新選擇帳號或繼續以訪客閱讀。';
 if(accountsEnabled()&&!url.searchParams.has('error')&&(code||token)){
  const db=await supabase();
  const {data,error}=code?await db.auth.exchangeCodeForSession(code):await db.auth.verifyOtp({token_hash:token!,type:'email'});
  if(!error&&authUserAllowed(data.user))return NextResponse.redirect(new URL(safeNext(url.searchParams.get('next')),origin),{headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
  if(!error){await db.auth.signOut({scope:'local'});(await cookies()).delete('dayday_editor');message='目前僅開放指定且已驗證的測試帳號，請改用受邀帳號登入。';}
 }
 return NextResponse.redirect(new URL('/login?message='+encodeURIComponent(message),origin),{headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
}
