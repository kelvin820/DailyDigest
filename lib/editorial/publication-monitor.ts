import {publicationStatus} from './publication-status';
import type {DocumentStore} from './web-store';
import {previousPublicationBefore,nextPublicationDate,publicationCadence} from '../../config/publication-cadence.mjs';

// A single external HTTP check can monitor both availability and the daily
// deadline, without treating the normal overnight wait as an outage.
export function evaluatePublicationMonitor(state:Awaited<ReturnType<typeof publicationStatus>>,now=Date.now()){
 const common={date:state.date,publicationStatus:state.status,deadline:state.deadline,...(state.errorCode?{errorCode:state.errorCode}:{})};
 const result=(healthy:boolean,reason:string)=>({...common,healthy,reason,...('counts' in state?{counts:state.counts,publishedAt:state.publishedAt,onTime:state.onTime}:{})});
 const deadline=Date.parse(state.deadline);
 if(state.status==='not_scheduled')return result(true,'not_a_publication_day');
 if(!Number.isFinite(deadline))return result(false,'invalid_publication_deadline');
 if(state.status==='published'){
  const c=state.counts;
  const complete=!!c&&c.articles===12&&c.images===12;
  return result(complete,complete?state.onTime?'published_on_time':'published_late_recovered':'publication_incomplete');
 }
 if(state.status==='disabled')return result(false,'automatic_publication_disabled');
 if(state.status==='action_required')return result(false,'generation_requires_attention');
 if(now<deadline-50*60000)return result(true,'before_readiness_deadline');
 if(state.status==='ready'&&now<deadline+5*60000)return result(true,'ready_for_publication');
 return result(false,now>=deadline+5*60000?'publication_overdue':'not_ready_before_publication');
}

// A rest day (or the next issue's preparation) must not clear an unresolved
// outage. Once a newer complete issue is published the service has recovered;
// historical dates retain their individual late/missing status.
export type PublicationMonitorResult=ReturnType<typeof evaluatePublicationMonitor>&{checkedDate:string;nextIssueDate?:string};
export async function monitorPublication(store:DocumentStore,date:string,now=Date.now()):Promise<PublicationMonitorResult>{
 const state=await publicationStatus(store,date,now),result=evaluatePublicationMonitor(state,now);
 if(!result.healthy||state.status==='published')return {...result,checkedDate:date};
 const previousDate=previousPublicationBefore(date);
 if(previousDate<nextPublicationDate(publicationCadence.effectiveFrom))return {...result,checkedDate:date};
 const previous=evaluatePublicationMonitor(await publicationStatus(store,previousDate,now),now);
 if(!previous.healthy)return {...previous,checkedDate:date,nextIssueDate:state.nextIssueDate??date};
 return {...result,checkedDate:date};
}
