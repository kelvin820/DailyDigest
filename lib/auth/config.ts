// Server configuration only. A public/anon key is never substituted with a service key.
export const accountsEnabled=()=>process.env.READER_ACCOUNTS_ENABLED==='true';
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
