// Server configuration only. A public/anon key is never substituted with a service key.
export const accountsEnabled=()=>process.env.READER_ACCOUNTS_ENABLED==='true';
export const googleLoginEnabled=()=>process.env.GOOGLE_LOGIN_ENABLED==='true';
export const authTestOnly=(env:Record<string,string|undefined>=process.env)=>!!env.READER_AUTH_TEST_EMAIL?.trim();
export function authEmailAllowed(email:string|undefined|null,env:Record<string,string|undefined>=process.env){
 const allowed=env.READER_AUTH_TEST_EMAIL?.trim().toLowerCase();
 return !allowed||email?.trim().toLowerCase()===allowed;
}
export function authUserAllowed(user:{id:string;email?:string|null;email_confirmed_at?:string|null}|null|undefined,env:Record<string,string|undefined>=process.env){
 return !!user?.id&&!!user.email&&!!user.email_confirmed_at&&Number.isFinite(Date.parse(user.email_confirmed_at))&&authEmailAllowed(user.email,env);
}
export function googleAuthorizationUrl(value:string,supabaseUrl:string){
 const url=new URL(value),expected=new URL(supabaseUrl);
 if(url.origin!==expected.origin||url.pathname!=='/auth/v1/authorize'||url.username||url.password||url.searchParams.get('provider')!=='google')throw Error('AUTH_REDIRECT_INVALID');
 return url.href;
}
// Vercel's unique deployment host keeps preview PKCE callbacks on the cookie origin.
// request.url alone can be normalized to localhost by Next.js.
export function authSiteOrigin(fallback:string,env:Record<string,string|undefined>=process.env){
 const url=new URL(env.APP_URL||(env.VERCEL==='1'&&env.VERCEL_URL?'https://'+env.VERCEL_URL:fallback));
 if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('AUTH_NOT_CONFIGURED');
 return url.origin;
}
export function authConfiguration(env:Record<string,string|undefined>=process.env){
 const prefixed=!!(env.DAILY_DIGEST_SUPABASE_URL||env.DAILY_DIGEST_SUPABASE_SECRET_KEY);
 const url=prefixed?env.DAILY_DIGEST_SUPABASE_URL:env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL;
 const key=prefixed?env.DAILY_DIGEST_SUPABASE_PUBLISHABLE_KEY||env.DAILY_DIGEST_SUPABASE_ANON_KEY:
  env.SUPABASE_PUBLISHABLE_KEY||env.SUPABASE_ANON_KEY||env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)throw Error('AUTH_NOT_CONFIGURED');
 let publicKey=key.startsWith('sb_publishable_');
 try{publicKey ||= JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString()).role==='anon';}catch{}
 if(!publicKey)throw Error('AUTH_NOT_CONFIGURED');
 return {url,key};
}
export function safeNext(value:unknown){
 if(typeof value!=='string'||!value.startsWith('/')||value.startsWith('//')||/[\\\x00-\x20]/.test(value))return '/account';
 return new URL(value,'https://dayday.invalid').origin==='https://dayday.invalid'?value:'/account';
}
