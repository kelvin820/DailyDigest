// Trial cadence confirmed by the owner on 2026-12-09. Historical daily issues
// retain their dates; never use day-of-month */3, which resets each month.
export const publicationCadence={intervalDays:3,anchorDate:'2026-12-08',effectiveFrom:'2026-12-09',publishTime:'12:00'};
const day=86400000;
function timestamp(date){const time=Date.parse(date+'T00:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(time)||new Date(time).toISOString().slice(0,10)!==date)throw Error('INVALID_DATE');return time;}
export function isPublicationDate(date){const time=timestamp(date);return date<publicationCadence.effectiveFrom||(time-timestamp(publicationCadence.anchorDate))/day%publicationCadence.intervalDays===0;}
export function nextPublicationDate(date){let time=timestamp(date);for(let i=0;i<publicationCadence.intervalDays;i++,time+=day){const candidate=new Date(time).toISOString().slice(0,10);if(isPublicationDate(candidate))return candidate;}throw Error('INVALID_CADENCE');}
export function nextPublicationAfter(date){return nextPublicationDate(new Date(timestamp(date)+day).toISOString().slice(0,10));}
export function previousPublicationDate(date){let time=timestamp(date);for(let i=0;i<publicationCadence.intervalDays;i++,time-=day){const candidate=new Date(time).toISOString().slice(0,10);if(isPublicationDate(candidate))return candidate;}throw Error('INVALID_CADENCE');}
export function previousPublicationBefore(date){return previousPublicationDate(new Date(timestamp(date)-day).toISOString().slice(0,10));}
export function preparationLeadDays(date){return date>=publicationCadence.effectiveFrom?1:0;}
