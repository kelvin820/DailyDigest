import {NextResponse} from 'next/server';
import {z} from 'zod';
import {readerLibrary} from '../../../../lib/reader/archive';
import {json} from '../../../../lib/api';
const query=z.object({before:z.iso.date(),edition:z.enum(['elementary','junior','senior'])});
export async function GET(request:Request){
  const url=new URL(request.url),parsed=query.safeParse({before:url.searchParams.get('before'),edition:url.searchParams.get('edition')});
  if(!parsed.success)return NextResponse.json({error:'INVALID_READER_QUERY'},{status:400});
  try{return json({stories:await readerLibrary(parsed.data.before,parsed.data.edition)});}
  catch{return NextResponse.json({error:'READER_LIBRARY_UNAVAILABLE'},{status:503});}
}
