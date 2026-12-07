import {cookies} from 'next/headers';
import {z} from 'zod';
import {json} from '../../../../lib/api';
import {editorOrigin,editorSecret,editorIdentity,equalSecret,editorToken,validEditorToken,limitLogin,EDITOR_COOKIE} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {webError,requestBody} from '../../../../lib/editorial/web-api';
export const runtime='nodejs';
export async function GET(){try{const ownerId=await editorIdentity();return json({unlocked:validEditorToken((await cookies()).get(EDITOR_COOKIE)?.value,editorSecret(),Date.now(),ownerId)});}catch(e){return webError(e);}}
export async function POST(req:Request){try{
 editorOrigin(req);const ownerId=await editorIdentity();const {secret}=z.object({secret:z.string().min(1).max(512)}).strict().parse(await requestBody(req));
 const expected=editorSecret();await limitLogin(documentStore());if(!equalSecret(secret,expected))throw Error('UNAUTHORIZED');
 (await cookies()).set(EDITOR_COOKIE,editorToken(expected,undefined,ownerId),{httpOnly:true,secure:process.env.VERCEL==='1'||new URL(req.url).protocol==='https:'||req.headers.get('x-forwarded-proto')==='https',sameSite:'strict',path:'/',maxAge:8*3600});
 return json({unlocked:true});
}catch(e){return webError(e);}}
export async function DELETE(req:Request){try{editorOrigin(req);await editorIdentity();(await cookies()).delete(EDITOR_COOKIE);return json({unlocked:false});}catch(e){return webError(e);}}
