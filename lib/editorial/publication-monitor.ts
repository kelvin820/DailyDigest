import type {publicationStatus} from './publication-status';

// A single external HTTP check can monitor both availability and the daily
// deadline, without treating the normal overnight wait as an outage.
export function evaluatePublicationMonitor(state:Awaited<ReturnType<typeof publicationStatus>>,now=Date.now()){
 const common={date:state.date,publicationStatus:state.status,deadline:state.deadline};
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
