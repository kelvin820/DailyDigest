// Trial three-day cadence ran 2026-12-09..2026-12-23; daily publication resumes
// from 2026-12-24 at 08:00 Taipei after pipeline slimming reduced per-issue text cost by ~90%.
export const publicationCadence={intervalDays:1,trialIntervalDays:3,anchorDate:'2026-12-08',effectiveFrom:'2026-12-09',dailyResumedFrom:'2026-12-24',publishTime:'08:00'};
export function formatPublishTimeZh(time=publicationCadence.publishTime){
 const hour=Number(String(time).split(':')[0]);
 const period=hour<12?'上午':hour===12?'中午':'下午';
 return `${period} ${time}`;
}
const day=86400000;
function timestamp(date){const time=Date.parse(date+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==date)throw Error('INVALID_DATE');return time;}
export function isPublicationDate(date){const time=timestamp(date);if(date<publicationCadence.effectiveFrom||date>=publicationCadence.dailyResumedFrom)return true;return (time-timestamp(publicationCadence.anchorDate))/day%publicationCadence.trialIntervalDays===0;}
export function nextPublicationDate(date){let time=timestamp(date);for(let i=0;i<publicationCadence.trialIntervalDays;i++,time+=day){const candidate=new Date(time).toISOString().slice(0,10);if(isPublicationDate(candidate))return candidate;}throw Error('INVALID_CADENCE');}
export function nextPublicationAfter(date){return nextPublicationDate(new Date(timestamp(date)+day).toISOString().slice(0,10));}
export function previousPublicationDate(date){let time=timestamp(date);for(let i=0;i<publicationCadence.trialIntervalDays;i++,time-=day){const candidate=new Date(time).toISOString().slice(0,10);if(isPublicationDate(candidate))return candidate;}throw Error('INVALID_CADENCE');}
export function previousPublicationBefore(date){return previousPublicationDate(new Date(timestamp(date)-day).toISOString().slice(0,10));}
export function preparationLeadDays(date){return date>=publicationCadence.effectiveFrom&&date<publicationCadence.dailyResumedFrom?1:0;}
