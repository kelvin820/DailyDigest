export type ReaderPlan='guest'|'free'|'paid'|'admin';
export function activePlan(entitlement:{plan:string;status:string;paid_until:string|null}|null,now=new Date()):ReaderPlan{
 return entitlement?.plan==='paid'&&entitlement.status==='active'&&(!entitlement.paid_until||Date.parse(entitlement.paid_until)>now.getTime())?'paid':'free';
}
export function canReadDate(plan:ReaderPlan,date:string,today:string,latest:string|null){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today)return false;
 if(plan==='paid'||plan==='admin')return true;
 if(date===latest)return true;
 const cutoff=new Date(today+'T12:00:00Z');cutoff.setUTCDate(cutoff.getUTCDate()-6);
 return plan==='free'&&date>=cutoff.toISOString().slice(0,10);
}
