type OwnerUser={id:string;email?:string|null;email_confirmed_at?:string|null};
export function editorOwnerMatches(user:OwnerUser|null|undefined,env:Record<string,string|undefined>=process.env){
 const email=env.EDITOR_OWNER_EMAIL?.trim().toLowerCase();
 return !!email&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)&&!!user?.id&&
  user.email?.trim().toLowerCase()===email&&!!user.email_confirmed_at&&Number.isFinite(Date.parse(user.email_confirmed_at))&&
  (!env.EDITOR_OWNER_USER_ID?.trim()||user.id===env.EDITOR_OWNER_USER_ID.trim());
}
