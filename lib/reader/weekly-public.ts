import 'server-only';
import {unstable_cache} from 'next/cache';
import {databaseConfigured,databaseConfiguration,documentStore} from '../editorial/web-store';
import {weeklyVocabularyPrefix,type WeeklyVocabularyJob} from '../editorial/weekly-vocabulary';
import {editionKeys} from '../../config/editions';
import {readingMode} from './mode.mjs';
const cached=unstable_cache(async()=>{
 if(!databaseConfigured()||readingMode()!=='public')return [];
 const rows=await documentStore().list<Pick<WeeklyVocabularyJob,'status'|'createdAt'|'summary'|'files'>>(weeklyVocabularyPrefix,['status','createdAt','summary','files']);
 return rows.filter(row=>row.status==='ready'&&row.summary&&editionKeys.every(e=>row.files[e])).sort((a,b)=>b.summary.weekEnd.localeCompare(a.summary.weekEnd)).slice(0,8).map(row=>({...row.summary,createdAt:row.createdAt}));
},['dayday-weekly-vocabulary-v1',databaseConfiguration().url||'unconfigured',readingMode()],{revalidate:60,tags:['dayday-weekly-vocabulary']});
export const publicWeeklyVocabulary=()=>cached();
