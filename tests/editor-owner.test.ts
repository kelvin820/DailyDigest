import test from 'node:test';
import assert from 'node:assert/strict';
import {editorOwnerMatches} from '../lib/auth/editor-owner-policy';
import {editorToken,validEditorToken} from '../lib/editorial/web-auth';

test('editor ownership requires a verified server user and a separate explicit owner allowlist',()=>{
 const user={id:'owner-id',email:'Owner@example.test',email_confirmed_at:'2026-12-07T00:00:00Z'};
 const env={EDITOR_OWNER_EMAIL:' owner@EXAMPLE.test '};
 assert.equal(editorOwnerMatches(user,env),true);
 for(const candidate of [null,{...user,email:'reader@example.test'},{...user,email_confirmed_at:null},{...user,email_confirmed_at:'invalid'},{...user,id:''}])assert.equal(editorOwnerMatches(candidate,env),false);
 for(const missing of [{},{READER_AUTH_TEST_EMAIL:user.email},{EDITOR_OWNER_EMAIL:'invalid'}])assert.equal(editorOwnerMatches(user,missing),false);
 assert.equal(editorOwnerMatches(user,{...env,EDITOR_OWNER_USER_ID:'someone-else'}),false);
 assert.equal(editorOwnerMatches(user,{...env,EDITOR_OWNER_USER_ID:user.id}),true);
});
test('editor unlock cookies are bound to the verified owner, rejecting old password-only cookies',()=>{
 const secret='synthetic-editor-secret-for-owner-tests',now=Date.now(),expires=now+60000;
 const bound=editorToken(secret,expires,'owner-a');
 assert.equal(validEditorToken(bound,secret,now,'owner-a'),true);
 assert.equal(validEditorToken(bound,secret,now,'owner-b'),false);
 assert.equal(validEditorToken(bound,secret,now),false);
 assert.equal(validEditorToken(editorToken(secret,expires),secret,now,'owner-a'),false);
 assert.equal(validEditorToken(bound,secret,expires+1,'owner-a'),false);
});
