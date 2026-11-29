import {storyCountOf} from '../../config/issue-settings.mjs';

// Each approved sheet owns its masthead, footer and edge-to-edge paper color.
export function printPdfOptions(issue){
 return storyCountOf(issue)===4?{displayHeaderFooter:false,margin:{top:0,bottom:0,left:0,right:0}}:{};
}
