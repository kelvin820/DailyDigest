'use server';
import {headers,cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {z} from 'zod';
import {supabase} from '../../lib/auth/server';
import {accountsEnabled,safeNext,authEmailAllowed,authSiteOrigin} from '../../lib/auth/config';
import {editorOrigin} from '../../lib/editorial/web-auth';
export async function login(form:FormData){
 const h=await headers(),origin=h.get('origin');if(!origin)throw Error('FORBIDDEN');
 editorOrigin(new Request(process.env.APP_URL||'https://'+h.get('host'),{headers:h}));
 if(!accountsEnabled())redirect('/login?message='+encodeURIComponent('帳號功能尚未開放。'));
 const email=z.string().trim().email().max(254).safeParse(form.get('email')),next=safeNext(form.get('next'));
 if(!email.success||form.get('website'))redirect('/login?message='+encodeURIComponent('請輸入有效的電子郵件。'));
 if(!authEmailAllowed(email.data))redirect('/login?message='+encodeURIComponent('此預備版僅供指定帳號測試。'));
 const site=authSiteOrigin(origin);
 if(origin!==site)redirect(new URL('/login?next='+encodeURIComponent(next),site).href);
 const jar=await cookies(),last=Number(jar.get('dd-login-wait')?.value||0);
 if(Date.now()-last<60000)redirect('/login?message='+encodeURIComponent('請稍等一分鐘再寄送。'));
 jar.set('dd-login-wait',String(Date.now()),{httpOnly:true,secure:new URL(origin).protocol==='https:',sameSite:'lax',maxAge:60,path:'/'});
 const db=await supabase(),{error}=await db.auth.signInWithOtp({email:email.data.toLowerCase(),options:{shouldCreateUser:true,emailRedirectTo:site+'/auth/callback?next='+encodeURIComponent(next)}});
 if(error){
  console.error('reader_auth_email_failed',{code:error.code,status:error.status});
  redirect('/login?message='+encodeURIComponent(error.status===429?'寄送次數已達限制，請稍後再試。':'登入信暫時無法寄出，請稍後再試。'));
 }
 redirect('/login?sent=1');
}
export async function logout(){
 const db=await supabase(),{error}=await db.auth.signOut({scope:'local'});
 if(error)redirect('/account?message='+encodeURIComponent('登出未完成，請重試。'));
 (await cookies()).delete('dayday_editor');
 redirect('/');
}
