import 'server-only';
import {redirect} from 'next/navigation';
import {readingMode} from './mode.mjs';
import {requireEditor} from '../editorial/web-auth';
export async function readerReviewGuard(){
 if(readingMode()==='demo')return;
 try{await requireEditor();}catch{redirect('/editor');}
}
