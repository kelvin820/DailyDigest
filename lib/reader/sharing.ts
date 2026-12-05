import type {Edition} from '../../config/editions';
export function storySharePath(date:string,edition:Edition,storyId:string){
 return `/issues/${encodeURIComponent(date)}?edition=${edition}#story-${encodeURIComponent(storyId)}`;
}
export const lineShareUrl=(url:string)=>'https://social-plugins.line.me/lineit/share?url='+encodeURIComponent(url);
export type ShareCard={date:string;edition:Edition;url:string;headline:string;category?:string;word?:{term:string;meaning:string};completion?:{count:number;streak:number}};
