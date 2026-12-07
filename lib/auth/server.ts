import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { redirect } from "next/navigation";
import { cache } from 'react';
import {readingMode} from '../reader/mode.mjs';
import {authConfiguration,accountsEnabled} from './config';

export const demoMode = () => readingMode() === 'demo';
export const previewMode = () => ['preview','public'].includes(readingMode());

export async function supabase() {
  const jar = await cookies();
  const {url,key} = authConfiguration();
  return createServerClient(url, key, {
    cookieOptions:{httpOnly:true,sameSite:'lax',secure:process.env.VERCEL==='1'||process.env.APP_URL?.startsWith('https://')},
    cookies: {
      getAll: () => jar.getAll(),
      setAll(values) {
        try {
          values.forEach(({ name, value, options }) => jar.set(name, value, options));
        } catch {
          // Server components cannot write cookies; the proxy refreshes sessions.
        }
      },
    },
  });
}

export const membership = cache(async (admin = false) => {
  if (previewMode()) throw Error('PREVIEW_READ_ONLY');
  const db = await supabase();
  const { data: { user }, error } = await db.auth.getUser();
  if (error || !user) throw Error("UNAUTHORIZED");
  if(admin){const {requireEditorOwner}=await import('./editor-owner');if((await requireEditorOwner()).id!==user.id)throw Error('FORBIDDEN');}
  const { data: member, error: memberError } = await db.from("site_members")
    .select("role,active").eq("user_id", user.id).single();
  if (memberError || !member?.active || (admin && member.role !== "admin")) {
    throw Error("FORBIDDEN");
  }
  return { db, user, role: member.role as "reader" | "admin" };
});

export async function pageMember(admin = false) {
  if (demoMode()) return { scope: "demo", role: "demo" as const };
  if (previewMode()) {
    if (admin) redirect('/');
    if(accountsEnabled()){
      const account=await (await import('../reader/access')).readerAccount();
      if(account.id)return {scope:'account:'+account.id,role:account.plan};
    }
    return {scope:'preview',role:'preview' as const};
  }
  try {
    const member = await membership(admin);
    return { scope: member.user.id, role: member.role };
  } catch {
    redirect("/login");
  }
}
