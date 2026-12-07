import 'server-only';
import {redirect} from 'next/navigation';
import {readingMode} from './mode.mjs';
import {requireEditor} from '../editorial/web-auth';
import {editorOwner} from '../auth/editor-owner';
export async function editorOwnerPageGuard(){
 if(readingMode()==='demo')return;
 if(!await editorOwner())redirect('/account');
}
export async function readerReviewGuard(){
 if(readingMode()==='demo')return;
 await editorOwnerPageGuard();
 try{await requireEditor();}catch{redirect('/editor');}
}
