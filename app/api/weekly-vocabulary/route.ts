import {json} from '../../../lib/api';
import {publicWeeklyVocabulary} from '../../../lib/reader/weekly-public';
export async function GET(){try{return json({weeks:await publicWeeklyVocabulary()});}catch{return json({error:'WEEKLY_UNAVAILABLE'},503);}}
