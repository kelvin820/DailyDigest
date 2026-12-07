import {createServerClient} from '@supabase/ssr';
import {NextResponse,type NextRequest} from 'next/server';
import {readingMode} from './lib/reader/mode.mjs';
import {accountsEnabled,authConfiguration} from './lib/auth/config';
export async function proxy(request:NextRequest){
 let response=NextResponse.next({request});
 if(accountsEnabled()&&request.nextUrl.pathname.startsWith('/preview-issues/')&&/\.(pdf|html|json)$/i.test(request.nextUrl.pathname)){
  const target=request.nextUrl.clone();target.pathname='/api/reader/static';target.search='';target.searchParams.set('path',request.nextUrl.pathname);
  response=NextResponse.rewrite(target);
 }
 if(readingMode()!=='published'&&!accountsEnabled())return response;
 // Static images and anonymous visits need no network session refresh.
 if(!request.cookies.getAll().some(c=>c.name.startsWith('sb-')&&c.name.includes('auth-token')))return response;
 const {url,key}=authConfiguration();
 const client=createServerClient(url,key,{cookieOptions:{httpOnly:true,sameSite:'lax',secure:process.env.VERCEL==='1'||process.env.APP_URL?.startsWith('https://')},cookies:{getAll:()=>request.cookies.getAll(),setAll:values=>{
  values.forEach(({name,value})=>request.cookies.set(name,value));
  const rewrite=response.headers.get('x-middleware-rewrite');
  response=rewrite?NextResponse.rewrite(new URL(rewrite),{request}):NextResponse.next({request});
  values.forEach(({name,value,options})=>response.cookies.set(name,value,options));
 }}});
 await client.auth.getClaims();
 response.headers.set('Cache-Control','private, no-store');return response;
}
export const config={matcher:['/((?!_next/static|_next/image|favicon.ico|fonts|.well-known/workflow/|.*\\.(?:png|jpg|jpeg|webp|svg|css|js)$).*)']};
