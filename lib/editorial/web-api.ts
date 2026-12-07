import {json} from '../api';
import {ZodError} from 'zod';

export function webError(error:unknown){
 const code=error instanceof Error?error.message:'REQUEST_FAILED';
 if(error instanceof ZodError||error instanceof SyntaxError)return json({error:'INVALID_REQUEST',message:'輸入格式不正確，請重新檢查。'},422);
 const messages:Record<string,string>={UNAUTHORIZED:'請先解鎖編輯室。',FORBIDDEN:'請從這個網站操作。',EDITOR_NOT_CONFIGURED:'管理密碼尚未生效，請確認 Vercel 已重新部署。',DATABASE_NOT_CONFIGURED:'資料庫設定尚未生效。',DATABASE_READ_FAILED:'無法讀取資料庫，請確認 Supabase 網址與服務金鑰屬於同一個專案。',DATABASE_WRITE_FAILED:'無法儲存至資料庫，請確認 Supabase 的資料表及服務金鑰設定。',LLM_NOT_CONFIGURED:'生成服務尚未設定。',RATE_LIMIT:'操作次數過多，請稍後再試。',NOT_FOUND:'找不到這個生成工作。',SOURCE_OUTSIDE_ISSUE_WINDOW:'選擇的來源超出這一期的日期範圍。',PUBLICATION_CHECKS_FAILED:'稿件、複核或 PDF 尚未全部通過，請先完成修訂。',REVIEW_VERSION_CHANGED:'審閱版本已改變，請重新載入。',NEWER_ISSUE_ALREADY_RELEASED:'同一天已有較新的刊物，不能用舊稿覆蓋。'};
 Object.assign(messages,{DATABASE_AUTH_FAILED:'Supabase 拒絕目前的服務憑證，請確認伺服器使用同一專案的 service role／secret key。',DATABASE_SCHEMA_MISSING:'Supabase 尚未找到既有的 app_settings 資料表，請確認指向原本已初始化的專案。',DATABASE_UNREACHABLE:'Vercel 目前無法連線 Supabase，請確認專案可用且網址正確。'});
 messages.DATABASE_PERMISSION_DENIED='資料庫已收到請求，但 service_role 缺少資料表權限；請補上既有 app_settings 表的伺服器角色權限，不需重跑初始化。';
 Object.assign(messages,{MODEL_SCHEMA_INVALID:'模型回覆格式不完整，已保存失敗紀錄；既有選題與刊物已保留。',NEWS_ANGLE_EVIDENCE_MISMATCH:'模型選擇的證據段落無法核對，已保留紀錄與既有選題。',NEWS_ASSESSMENT_INCOMPLETE:'模型未完整評選所有候選正文，已保留紀錄；今日選題不受影響。',NEWS_RESUME_UNAVAILABLE:'原候選資料不完整或來源設定已改變，無法沿用這次初篩。',NEWS_POOL_TOO_SMALL:'目前通過正文核對的故事不足四篇。請增加來源或題材，再更新 shortlist。',INVALID_NEWS_SELECTION:'這份 shortlist 或選題已改變，請重新載入後選擇。',NEWS_ARTICLE_UNAVAILABLE:'選中的文章暫時無法讀取，請回編輯室換一篇故事。',NEWS_SENSITIVE_STORY:'這篇來源含較敏感的內容，請換一篇適合讀者的故事。',NEWS_EVIDENCE_MISMATCH:'來源核對尚未通過，請查看紀錄或改選其他故事。',NEWS_POOL_EXHAUSTED:'候選來源均暫不可用，已保留紀錄，請更新 shortlist。',BUDGET_EXCEEDED:'今天的模型用量已達設定上限，已保留完成的結果。'});
 messages.AI_IMAGES_INCOMPLETE='配圖尚未完成，請先處理缺少的插畫；重試 PDF 不會補圖。';
 Object.assign(messages,{NEWS_POOL_TOO_SMALL:'目前讀過正文、可核對且適合讀者的故事不足四篇。請增加來源或稍後更新；既有選題已保留。',NEWS_NO_REPLACEMENT:'這份清單暫無其他合適候補，可取消勾選自行選題，或更新 shortlist。',NEWS_REFRESH_WOULD_DROP_SELECTION:'已選故事在這次更新中未通過核對，已保留原清單與選題；請先檢查原故事再更新。',NEWS_CONFLICT:'選題已在另一個頁面更新，請重新載入；這次更新沒有覆蓋其他人的選擇。'});
 Object.assign(messages,{QUIZ_REVIEW_CHANGED:'測驗版本已改變，請重新載入後核對。',QUIZ_SOURCE_CHANGED:'測驗與正文版本不一致，請重新載入。',QUIZ_EVIDENCE_INVALID:'題目仍有原文依據或單字檢查未通過，請先修正。',QUIZ_QUESTION_INVALID:'單題格式或題型不正確，已保留原稿。',QUIZ_RETRY_NOT_READY:'這題目前不能直接重試，請先查看生成紀錄。',PUBLISHED_QUIZ_IMMUTABLE:'這份測驗已隨期刊發布，不能直接修改舊刊。',PUBLICATION_IN_PROGRESS:'這份測驗已核准進入發布流程並鎖定。可繼續失敗的發布；若需改內容，請另建修訂稿。',QUIZ_START_FAILED:'背景單題工作暫時未能啟動，原稿已保留，請按重試單題。',JOB_CONFLICT:'工作正在更新，請稍後重新載入。'});
 messages.DATABASE_NOT_SERVICE_KEY='目前設定不是 service_role／secret 的伺服器金鑰，請確認 Vercel 的 SUPABASE_SERVICE_ROLE_KEY。';
 messages.NEWS_SELECTION_LOCKED='本期已開始自動製作，四篇選題已鎖定。若要換題，請先暫停自動出刊；已完成的工作仍保留。';
 Object.assign(messages,{SETUP_MARKETPLACE_REQUIRED:'尚未找到 Vercel Marketplace 的新 Supabase 設定。',SETUP_POSTGRES_NOT_CONFIGURED:'Vercel 尚未提供新庫的 PostgreSQL 連接字串，請確認整合已連到 Production。',SETUP_INVALID_PROJECT:'新 Supabase 的網址格式不正確。',SETUP_PROJECT_MISMATCH:'資料庫連接字串與 Supabase Project URL 不屬於同一專案，已停止初始化。',SETUP_DATABASE_NOT_EMPTY:'這個專案已有資料，已停止初始化並保留現有內容。',SETUP_TLS_FAILED:'資料庫憑證驗證失敗，請提供 Supabase 的伺服器 CA 憑證再重試。',SETUP_DATABASE_UNREACHABLE:'Vercel 無法連到 PostgreSQL，請確認新專案已啟動及整合連接字串有效。',SETUP_DATABASE_AUTH_FAILED:'PostgreSQL 拒絕連接憑證，請在 Vercel 重新同步這個 Supabase 整合。',SETUP_CONNECTION_FAILED:'目前無法檢查資料庫連接，請稍後再試。',SETUP_INITIALIZATION_FAILED:'初始化未完成，交易已回滾並保留原資料；請查看後端診斷。',SETUP_VERIFICATION_FAILED:'初始化後的檢查尚未通過，請保留紀錄並檢查。'});
 messages.EDITOR_OWNER_NOT_CONFIGURED='站主帳號尚未設定，管理功能暫時關閉。';
 const status=code==='UNAUTHORIZED'?401:code==='FORBIDDEN'?403:code==='RATE_LIMIT'?429:code==='NOT_FOUND'?404:code.includes('NOT_CONFIGURED')||code.startsWith('DATABASE_')?503:409;
 if(status>=500)console.error('editorial_api_failed',{code:/^[A-Z_]+$/.test(code)?code:'REQUEST_FAILED'});
 return json({error:messages[code]?code:'REQUEST_FAILED',message:messages[code]||'這次操作未完成，請重新載入查看狀態。'},status);
}
export async function requestBody(req:Request){const text=await req.text();if(text.length>16000)throw Error('INVALID_REQUEST');return JSON.parse(text);}
