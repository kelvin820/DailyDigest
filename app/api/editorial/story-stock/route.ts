import {requireEditor} from '../../../../lib/editorial/web-auth';
import {documentStore} from '../../../../lib/editorial/web-store';
import {storyStockSummary} from '../../../../lib/editorial/story-stock';
import {json} from '../../../../lib/api';
import {webError} from '../../../../lib/editorial/web-api';
export const dynamic='force-dynamic';
export async function GET(){try{await requireEditor();return json(await storyStockSummary(documentStore()));}catch(e){return webError(e);}}
