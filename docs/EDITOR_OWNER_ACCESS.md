# 站主管理入口與權限

2026-12-07。依使用者要求，移除所有公開頁尾的「網站管理」連結。唯一的站內管理入口放在站主登入後的 `/account`；訪客、一般帳號與付費帳號均不顯示。網址本身不當作秘密或授權依據。

## 驗證順序

1. 伺服器透過 Supabase `auth.getUser()` 驗證目前的登入，不信任前端傳入的 email、會員方案或 metadata。
2. 登入使用者必須有已確認的 email，並與伺服器獨立設定 `EDITOR_OWNER_EMAIL` 精確比對（忽略大小寫與前後空白）。不沿用讀者測試白名單授予管理權；沒設定站主時關閉管理權限。可選擇再用 `EDITOR_OWNER_USER_ID` 綁定 UUID。
3. 通過站主驗證，才可看到編輯室的管理密碼表單。生成、審閱及發布仍要求原本管理密碼解鎖。解鎖 cookie 的簽章綁定站主 UUID；舊的僅憑密碼 cookie 不再有效。
4. 每個管理頁面、管理 API 與既有 admin membership 檢查都驗證站主；不是只在導覽、layout 或 proxy 隱藏內容。讀者登出同時移除本機編輯室 cookie。失效的 Supabase session 也不能繼續使用編輯室 cookie。

`/editor`、`/editor/setup`、`/editor/accounts`、`/editor/jobs/*` 與 `/review/*` 在未通過站主驗證時回到 `/account`。站主未解鎖時，審核頁回到編輯室。`/api/editorial/session`、setup 密碼入口、jobs、status 及其他互動管理 API 都檢查站主；單獨知道管理密碼不能換到管理 cookie。

## 自動化與開發

Cron 與內部 PDF 使用既有伺服器憑證，不依賴讀者瀏覽器的登入狀態。既有最長 30 分鐘的 `EDITOR_SETUP_TOKEN` 僅在原本明確允許的機器端操作有效，不能用來建立互動管理 session。`resume-approved-daily.ts` 只接受這條既有短效授權路徑，不再以管理密碼登入。

只有明確 `DEMO_MODE=true` 的離線示範可略過站主登入；正式與一般 Preview 不保留密碼單獨登入的 fallback。舊 `check-live-editor-api.ts` 的純密碼流程已不適用這項設計，不得為了讓它通過而降低保護。

## 驗證

- 單元測試：已確認 email、未設定／錯誤站主、未確認 email、可選 UUID 約束、cookie 綁定與過期。
- `node scripts/qa-reader-accounts.mjs --owner-only`：本機合成 Auth／資料庫、真實 Next 與 Chrome；測訪客／其他讀者／付費／未確認帳號、正確密碼但沒有站主、舊 cookie、被挪用 cookie、session 撤銷、站主解鎖、登出及原有短效自動化。
- 加上 `--owner-missing`：確認缺少站主設定時不退回只驗管理密碼。
- `--site-only`：確認公開頁面移除入口及審核頁的帳號檢查。
- 一般帳號同步與完整出刊驗證工具使用獨立合成站主；不寄出真實郵件，不以假登入冒稱正式帳號驗收。

目前本機結果：209 項單元測試、正式 build／型別、修改範圍 lint、站主權限、缺少站主設定、公開頁面及原有帳號同步驗證均通過。擴大執行 `qa-web-editorial.mjs` 時，站主解鎖、模型兩次與六份 PDF 已完成，但在 PDF 續作的彩色檔上傳次數斷言遇到 `2 !== 1`；不把這份完整舊流程測試列為通過，亦未放寬其斷言或修改 PDF 生產程式。紀錄 `.runtime/editor-owner-editorial-qa.log` 與 `output/web-editorial/failure.log`。另以 `qa-news-workflow.mjs --api-only` 完成目前排程 workflow 的隔離驗證：真實 Next／Workflow／PDF、外部合成服務，包含十二篇／十二圖／六份 PDF、自動發布、重試及獨立每週詞表；這一輪沒有桌面瀏覽器關頁操作，不把 API-only 結果稱為完整人工瀏覽驗收。

正式站的個人操作方式：用既有私人帳號登入 → 我的帳號 → 網站管理 → 進入編輯室 → 管理密碼。這項變更不解決郵件寄送額度，實際登入仍須完成既有 email 流程；Google OAuth 尚未啟用。

已部署至正式站，來源 `4584b0d`，最終部署 `dpl_EPpDtLhzhp2jS9oP6HZAHG18eQLj`（READY）。18 項正式站匿名檢查通過：公開頁無入口，管理頁 307 回 `/account`，互動管理 API 401；既有文章及抽查 PDF 雜湊一致。真正的站主登入、個人資料同步仍待使用者操作，未代寄登入信。完整部署證據見 [讀者網站交接](PUBLIC_SITE_RELEASE.md)。
