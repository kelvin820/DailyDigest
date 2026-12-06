import {NextResponse} from 'next/server';
import {supabase} from '../../../lib/auth/server';
import {safeNext,accountsEnabled} from '../../../lib/auth/config';
export async function GET(request:Request){
 const url=new URL(request.url),origin=new URL(process.env.APP_URL||request.url).origin,code=url.searchParams.get('code'),token=url.searchParams.get('token_hash');
 if(accountsEnabled()&&(code||token)){
  const db=await supabase();
  const {error}=code?await db.auth.exchangeCodeForSession(code):await db.auth.verifyOtp({token_hash:token!,type:'email'});
  if(!error)return NextResponse.redirect(new URL(safeNext(url.searchParams.get('next')),origin),{headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
 }
 return NextResponse.redirect(new URL('/login?message='+encodeURIComponent('登入連結無效或已過期，請重新寄送。'),origin),{headers:{'Cache-Control':'private, no-store'}});
}
