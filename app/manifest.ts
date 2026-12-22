import type {MetadataRoute} from 'next';

export default function manifest():MetadataRoute.Manifest{
 return {
  name:'Daily Digest by DayDay',
  short_name:'Daily Digest',
  description:'每三天四篇世界新聞，國小 A1、國中 A2、高中 B1 三種英文分級閱讀。',
  start_url:'/',
  display:'standalone',
  background_color:'#f7e2d2',
  theme_color:'#316559',
  lang:'zh-Hant',
  icons:[
   {src:'/icon.png',sizes:'any',type:'image/png'},
  ],
 };
}
