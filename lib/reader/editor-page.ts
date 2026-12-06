import 'server-only';
import {redirect} from 'next/navigation';
import {accountsEnabled} from '../auth/config';
import {requireEditor} from '../editorial/web-auth';
export async function readerReviewGuard(){
 if(!accountsEnabled())return;
 try{await requireEditor();}catch{redirect('/editor');}
}
