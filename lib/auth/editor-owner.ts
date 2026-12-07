import 'server-only';
import {cache} from 'react';
import {cookies} from 'next/headers';
import {supabase} from './server';
import {editorOwnerMatches} from './editor-owner-policy';

export const editorOwner=cache(async()=>{
 if(!process.env.EDITOR_OWNER_EMAIL?.trim())return null;
 if(!(await cookies()).getAll().some(c=>c.name.startsWith('sb-')&&c.name.includes('auth-token')))return null;
 const {data:{user},error}=await (await supabase()).auth.getUser();
 if(error||!user||!editorOwnerMatches(user))return null;
 return {id:user.id};
});
export async function requireEditorOwner(){
 if(!process.env.EDITOR_OWNER_EMAIL?.trim())throw Error('EDITOR_OWNER_NOT_CONFIGURED');
 const owner=await editorOwner();if(!owner)throw Error('UNAUTHORIZED');return owner;
}
