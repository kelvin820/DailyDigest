# 分享與每週列印

核准改善計畫 P4，2026-12-05。施工分支 `codex/sharing-print`；基於已上線的 P1／P2。維持報紙風與既有出刊 PDF；不加追蹤、不寄電子報、不呼叫文字或圖片模型。

## 文章與成果分享

正式已刊文章提供「分享這篇」展開區：系統分享（支援時）、複製此版本連結、LINE 分享及下載 PNG。網址固定為 `/issues/<date>?edition=<level>#story-<id>`，清除與分享無關的來源查詢；打開後定位該篇、保持程度。試閱與虛構樣刊不提供公開分享操作。複製權限失敗時提供可選取網址。

PNG 在使用者裝置以 Canvas 產生 1080×1080，不上傳、不使用模型，不取外站圖片。內容是標題、程度、分類、日期、一個生詞與中文、站名和完整文章連結；紙色沿用三程度。字體與 Canvas 程式等按下下載才載入，避免拖慢首屏。點分享才啟動系統分享或 LINE，不自動對外傳送。

當天正式一期全部標記已讀，完成橫幅旁會提供「分享今日成果」，圖中顯示實際篇數與目前本機讀者連續閱讀天數，不含姓名或私人閱讀明細。歷史一期完成不顯示今日成果。

首頁列印入口標為「列印本期 · 彩色 PDF」，並保留省墨連結。兩者下載既有發布檔，不觸發渲染。

## 每週生詞表

沿用現有台北午夜每日 Cron，不另增加排程項或憑證。星期日會啟動獨立 `weeklyVocabularyWorkflow`，睡眠到當日 13:00，讀取週一至週日當時已刊的最高版本。每日自動出刊與這份詞表的生成各自獨立。

規格的「四期／32 詞」與每日出刊不一致；實作保留全部已刊來源。七期完整時每個程度 56 詞，少刊則如實列出期數／詞數，原詞在不同故事出現仍按出處保留。不採用讀者私人生詞本，也不混合三種程度。未刊、試閱、虛構稿排除；13:00 以後晚刊不追寫已完成詞表。

`lib/reader/weekly-vocabulary.ts` 收集資料，`lib/editorial/weekly-vocabulary.ts` 首次保存不可變來源快照及雜湊，`lib/pdf/weekly-vocabulary.ts` 用既有 Chromium、字體與私有儲存系統產生三份省墨 A4 PDF。每頁有 DAILY DIGEST 頁首與品牌頁尾；每頁最多十二詞，長釋義自動減少列數，保持字級，不剪裁或縮成單頁。保存每個程度的檔案收據，失敗續做跳過已完成的程度。沒有新資料表、migration 或付費模型呼叫。

詞表資料使用既有 `app_settings` 的 `dayday:web:v1:weekly-vocabulary:<Sunday>`，檔案在 `issue-files/weekly-vocabulary/<Sunday>/<fingerprint>/<edition>-<fileHash>.pdf`，檔案依內容識別，避免重疊投遞覆蓋另一份收據的內容。三份全部完成才列為 ready。公開索引僅選摘要欄位，讀者不必下載完整詞表正文；`/issues` 在背景載入最多八週，不阻塞日曆或日期清單。

`GET /api/weekly-vocabulary` 回傳 ready 摘要；`GET /api/weekly-vocabulary/<Sunday>?edition=...` 核對收據與 SHA-256 後下載既存檔案，不會寫入或渲染。會員模式不提供此公開資料。私人恢復端點 `POST /api/internal/weekly-vocabulary` 需要現有 Cron bearer，內容 `{date: Sunday, attempt: 0..9}`；同 attempt 重送復用工作，改 attempt 可重啟失敗流程，但仍使用同一快照且保留檔案收據。不得把正式 Cron secret 匯出到聊天或測試。

## 驗證入口

- `tests/sharing-print.test.ts`：分享 URL、七日界線、版本與試閱過濾、56 詞、快照凍結與 PDF 上傳失敗續做。
- `DD_QA_DEV=1 node scripts/qa-news-workflow.mjs`：先跑完整編輯／審核／發布，再呼叫 `scripts/qa-sharing-print.mjs` 驗證分享圖、剪貼簿降級、逐篇連結、今日成果卡與獨立每週背景生成。測試只連隔離外部服務。系統分享使用 mock，不能宣稱實際 iOS／Android 系統分享面板已測。
- `output/sharing-print-qa/` 保存 PNG、PDF、畫面與驗證結果，不進 Git。需把最新 PDF 渲染成圖片，逐頁確認字型、頁首、頁尾、分頁與表格不溢出。

P5 的體裁、分類／系列、Hero 與難度建議，以及最後 P3 的帳號同步與 PWA 仍未施工。
