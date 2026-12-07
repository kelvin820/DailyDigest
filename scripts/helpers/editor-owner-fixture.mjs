// Local synthetic Auth only. Never use these values with a live service.
import {createHmac} from 'node:crypto';
export const fixtureOwner={id:'00000000-0000-4000-8000-0000000000a1',aud:'authenticated',role:'authenticated',email:'owner@example.test',email_confirmed_at:'2026-12-07T00:00:00Z',app_metadata:{},user_metadata:{},created_at:'2026-12-07T00:00:00Z'};
const anon='sb_publishable_local_editor_owner_fixture';
export const editorOwnerEnvironment={EDITOR_OWNER_EMAIL:fixtureOwner.email,EDITOR_OWNER_USER_ID:fixtureOwner.id,DAILY_DIGEST_SUPABASE_PUBLISHABLE_KEY:anon,SUPABASE_PUBLISHABLE_KEY:anon,READER_ACCOUNTS_ENABLED:'false'};
export function editorOwnerCookie(origin){
 const payload=Buffer.from(JSON.stringify({sub:fixtureOwner.id,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000)})).toString('base64url');
 const body='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.'+payload;
 const access_token=body+'.'+createHmac('sha256','synthetic-local-owner').update(body).digest('base64url');
 const session={access_token,refresh_token:'synthetic-local-owner',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user:fixtureOwner};
 return {name:'sb-127-auth-token',value:'base64-'+Buffer.from(JSON.stringify(session)).toString('base64url'),url:origin,httpOnly:true,sameSite:'Lax'};
}
export function serveEditorOwnerAuth(req,res){
 if(new URL(req.url,'http://localhost').pathname!=='/auth/v1/user')return false;
 let valid=false;try{const p=JSON.parse(Buffer.from(req.headers.authorization.split(' ')[1].split('.')[1],'base64url'));valid=p.sub===fixtureOwner.id&&p.exp>Date.now()/1000;}catch{}
 res.writeHead(valid?200:401,{'Content-Type':'application/json'});res.end(JSON.stringify(valid?fixtureOwner:{message:'Invalid synthetic session'}));return true;
}
