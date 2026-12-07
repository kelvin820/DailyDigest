import {z} from 'zod';
import {json,apiError} from '../../../../../lib/api';
import {requireIssueAccess} from '../../../../../lib/reader/access';
import {webRelease} from '../../../../../lib/editorial/web-public';
import {quizSlot} from '../../../../../lib/learning/quiz';
import {validQuiz,quizHash} from '../../../../../lib/learning/quiz-server';
import {readingMode} from '../../../../../lib/reader/mode.mjs';
const query=z.object({date:z.iso.date(),edition:z.enum(['elementary','junior','senior']),revision:z.coerce.number().int().positive()});
export async function GET(request:Request,{params}:{params:Promise<{date:string}>}){
 try{
 const url=new URL(request.url),input=query.safeParse({...await params,edition:url.searchParams.get('edition'),revision:url.searchParams.get('revision')});
 if(!input.success)return json({error:'INVALID_QUIZ_QUERY'},400);
 await requireIssueAccess(input.data.date);
 if(readingMode()!=='public')return json({quizzes:{}});
 const release=await webRelease(input.data.date),issue=release?.editions.find(e=>e.edition===input.data.edition);
 if(!issue||issue.revision!==input.data.revision)return json({quizzes:{}});
 const quizzes=Object.fromEntries(issue.articles.flatMap(a=>{
  const q=release!.quizzes?.[quizSlot(issue.edition,a.storyId)];return q&&validQuiz(q,a)?[[a.storyId,{version:q.version,sourceHash:q.sourceHash,quizHash:quizHash(q),questions:q.questions}]]:[];
 }));
 return json({quizzes});
 }catch(error){return apiError(error);}
}
