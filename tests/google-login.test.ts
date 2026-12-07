import test from 'node:test';
import assert from 'node:assert/strict';
import {authUserAllowed,googleAuthorizationUrl} from '../lib/auth/config';
test('Google login accepts only the configured Supabase authorization endpoint',()=>{
 const base='https://project.supabase.co';
 assert.equal(googleAuthorizationUrl(base+'/auth/v1/authorize?provider=google&code_challenge=pkce',base),base+'/auth/v1/authorize?provider=google&code_challenge=pkce');
 for(const value of ['https://evil.test/auth/v1/authorize?provider=google',base+'/other?provider=google',base+'/auth/v1/authorize?provider=github','https://user:secret@project.supabase.co/auth/v1/authorize?provider=google'])assert.throws(()=>googleAuthorizationUrl(value,base));
});
test('both email and OAuth callback require a verified email and retain the private test restriction',()=>{
 const user={id:'existing-account-id',email:'Alice@example.test',email_confirmed_at:'2026-12-07T00:00:00Z'};
 assert.equal(authUserAllowed(user,{READER_AUTH_TEST_EMAIL:'alice@example.test'}),true);
 assert.equal(authUserAllowed({...user,email:'bob@example.test'},{READER_AUTH_TEST_EMAIL:'alice@example.test'}),false);
 for(const bad of [null,{...user,id:''},{...user,email:null},{...user,email_confirmed_at:null},{...user,email_confirmed_at:'bad'}])assert.equal(authUserAllowed(bad,{}),false);
 assert.equal(authUserAllowed(user,{}),true);
});
