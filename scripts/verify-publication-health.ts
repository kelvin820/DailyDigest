import {documentStore,databaseConfiguration,WEB_PREFIX} from '../lib/editorial/web-store';
import {jobFingerprint} from '../lib/editorial/web-jobs';
import type {WebJob,WebRelease} from '../lib/editorial/web-types';
if(process.env.VERCEL_ENV!=='production'||process.env.DD_VERIFY_PUBLICATION_HEALTH!=='2026-12-07')throw Error('EXPLICIT_HEALTH_VERIFY_REQUIRED');
const config=databaseConfiguration();if(config.source!=='marketplace'||new URL(config.url||'').hostname!=='oaeihtxvtljnpzuxqtvc.supabase.co')throw Error('HEALTH_PROJECT_MISMATCH');
const date='2026-12-07',store=documentStore(),release=await store.get<WebRelease>(WEB_PREFIX+'release:'+date);
if(!release||release.jobId!=='f191bf82-e471-4444-8e43-36d02c66e7c2')throw Error('PUBLISHED_ISSUE_REQUIRED_BEFORE_HEALTH_TEST');
const before=(await store.get<WebJob>(WEB_PREFIX+'job:'+release.jobId))!,fingerprint=jobFingerprint(before),usage=JSON.stringify(before.usage),base='https://daily-digest-wine-two.vercel.app/api/cron/publication-watchdog';
const denied=await fetch(base);if(denied.status!==401)throw Error('HEALTH_AUTH_MISSING');
const key=process.env.CRON_SECRET?.trim();if(!key)throw Error('CRON_CONFIGURATION_REQUIRED');
const statuses=[];
for(let i=0;i<2;i++){const r=await fetch(base,{headers:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('HEALTH_STATUS_'+r.status);const j=await r.json();if(j.status!=='published'||j.date!==date)throw Error('HEALTH_PUBLISHED_STATE_MISMATCH');statuses.push(j.status);}
const after=(await store.get<WebJob>(WEB_PREFIX+'job:'+release.jobId))!;if(jobFingerprint(after)!==fingerprint||JSON.stringify(after.usage)!==usage)throw Error('HEALTH_CHANGED_PAID_CONTENT');
console.log('WATCHDOG_LIVE_VERIFIED '+JSON.stringify({date,unauthorized:401,authenticatedStatuses:statuses,paidContentAndUsageUnchanged:true,releaseStillSameJob:(await store.get<WebRelease>(WEB_PREFIX+'release:'+date))?.jobId===release.jobId}));
