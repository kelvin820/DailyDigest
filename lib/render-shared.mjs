export const categories={world:"World & Politics",business:"Business",technology:"Technology",culture:"Culture",nature:"Nature",science:"Science"};
export const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function safeUrl(s){try{const u=new URL(s);return u.protocol==="https:"&&!u.username&&!u.password?esc(u.href):"#"}catch{return "#"}}
