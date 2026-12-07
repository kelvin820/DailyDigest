import {NextResponse} from 'next/server';
import {supabase} from '../../../lib/auth/server';
import {safeNext,accountsEnabled,authSiteOrigin,authEmailAllowed} from '../../../lib/auth/config';
export async function GET(request:Request){
 const url=new URL(request.url),origin=authSiteOrigin(request.url),code=url.searchParams.get('code'),token=url.searchParams.get('token_hash');
 if(accountsEnabled()&&(code||token)){
  const db=await supabase();
  const {data,error}=code?await db.auth.exchangeCodeForSession(code):await db.auth.verifyOtp({token_hash:token!,type:'email'});
  if(!error&&authEmailAllowed(data.user?.email))return NextResponse.redirect(new URL(safeNext(url.searchParams.get('next')),origin),{headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}});
  if(!error)await db.auth.signOut({scope:'local'});
 }
 return NextResponse.redirect(new URL('/login?message='+encodeURIComponent('登入連結無效或已過期，請重新寄送。'),origin),{headers:{'Cache-Control':'private, no-store'}});
}
