import {readFile} from 'node:fs/promises';
import {resolve,sep} from 'node:path';
import {json,apiError} from '../../../../lib/api';
import {accountsEnabled} from '../../../../lib/auth/config';
import {requireIssueAccess} from '../../../../lib/reader/access';
import {requireEditor} from '../../../../lib/editorial/web-auth';
import {publicationCatalog} from '../../../../lib/publications/catalog';
export const dynamic='force-dynamic';
export async function GET(request:Request){
 try{
 const path=new URL(request.url).searchParams.get('path')||'';
 if(!/^\/preview-issues\/\d{4}-\d{2}-\d{2}\/[a-zA-Z0-9_./-]+\.(pdf|html|json)$/.test(path)||path.includes('..'))return json({error:'NOT_FOUND'},404);
 if(accountsEnabled()){
  const release=publicationCatalog.releases.find(r=>Object.values(r.pdfPaths).includes(path));
  if(release){try{await requireIssueAccess(release.editions[0].issueDate);}catch(error){try{await requireEditor();}catch{return apiError(error);}}}
  else await requireEditor();
 }
 const root=resolve('public/preview-issues'),file=resolve('public','.'+path);
 if(!file.startsWith(root+sep))return json({error:'NOT_FOUND'},404);
 const bytes=await readFile(file);
 return new Response(bytes,{headers:{'Content-Type':path.endsWith('.pdf')?'application/pdf':path.endsWith('.json')?'application/json':'text/html; charset=utf-8','Cache-Control':'private, no-store'}});
 }catch(error){if(error instanceof Error&&'code'in error&&error.code==='ENOENT')return json({error:'NOT_FOUND'},404);return apiError(error);}
}
