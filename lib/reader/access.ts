import 'server-only';
import {cache} from 'react';
import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {supabase} from '../auth/server';
import {accountsEnabled,authEmailAllowed} from '../auth/config';
import {activePlan,canReadDate,type ReaderPlan} from './access-policy';
import {webReleases} from '../editorial/web-public';
import {publishedIssues} from '../publications/catalog';
import {taipeiDate} from '../content/metrics';
export const readerAccount=cache(async()=>{
 if(!accountsEnabled())return {id:null,email:null,plan:'guest' as ReaderPlan};
 // Anonymous page views never make an Auth request.
 if(!(await cookies()).getAll().some(c=>c.name.startsWith('sb-')&&c.name.includes('auth-token')))return {id:null,email:null,plan:'guest' as ReaderPlan};
 const db=await supabase(),{data:{user},error}=await db.auth.getUser();
 if(error){if(error.status===400||error.status===401||error.status===403)return {id:null,email:null,plan:'guest' as ReaderPlan};throw Error('AUTH_UNAVAILABLE');}
 if(!user||!authEmailAllowed(user.email))return {id:null,email:null,plan:'guest' as ReaderPlan};
 const [entitlement,member]=await Promise.all([
 db.from('reader_entitlements').select('plan,status,paid_until').eq('user_id',user.id).maybeSingle(),
 db.from('site_members').select('role,active').eq('user_id',user.id).maybeSingle()]);
 if(entitlement.error||member.error)throw Error('ACCOUNT_UNAVAILABLE');
 return {id:user.id,email:user.email??null,plan:member.data?.active&&member.data.role==='admin'?'admin' as const:activePlan(entitlement.data)};
});
export const latestIssueDate=cache(async()=>[...(await webReleases()).map(r=>r.issueDate),...publishedIssues().map(r=>r.editions[0].issueDate)].sort().at(-1)??null);
export async function dateAccess(date:string){
 if(!accountsEnabled())return true;
 const [account,latest]=await Promise.all([readerAccount(),latestIssueDate()]);
 return canReadDate(account.plan,date,taipeiDate(),latest);
}
export async function requireIssueAccess(date:string){
 if(await dateAccess(date))return;
 throw Error((await readerAccount()).id?'MEMBERSHIP_REQUIRED':'LOGIN_REQUIRED');
}
export async function issuePageAccess(date:string){
 if(await dateAccess(date))return;
 redirect('/account?next='+encodeURIComponent('/issues/'+date)+'&locked=1');
}
export async function requireReader(){
 if(!accountsEnabled())throw Error('AUTH_NOT_CONFIGURED');
 const account=await readerAccount();if(!account.id)throw Error('UNAUTHORIZED');
 return account as typeof account & {id:string};
}
