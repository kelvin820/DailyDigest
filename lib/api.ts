import {NextResponse} from "next/server";import {ZodError} from 'zod';
export const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
export function apiError(e:unknown){
 if(e instanceof ZodError)return json({error:'VALIDATION_FAILED',issues:e.issues.map(i=>({path:i.path,message:i.message}))},422);
 if(e instanceof SyntaxError)return json({error:'INVALID_JSON'},400);
 const message=e instanceof Error?e.message:"Unknown";
 const status=message==="PREVIEW_READ_ONLY"?409:['UNAUTHORIZED','LOGIN_REQUIRED'].includes(message)?401:['FORBIDDEN','MEMBERSHIP_REQUIRED'].includes(message)?403:message.includes("NOT_CONFIGURED")||message.endsWith('_UNAVAILABLE')||message==='ACCOUNT_RECORD_LIMIT'?503:400;
 return json({error:status===400?"REQUEST_FAILED":message},status);
}
export function checkOrigin(req:Request){const expected=new URL(process.env.APP_URL||"http://localhost:3000").origin;if(req.headers.get("origin")!==expected)throw Error("FORBIDDEN")}
