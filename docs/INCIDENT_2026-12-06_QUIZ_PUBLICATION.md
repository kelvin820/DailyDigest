# 2026-12-06 測驗阻擋自動發布

## 實際原因

正式 plan 的 job `23fa1637-e626-4597-ba98-2a19e94c40ad` 已完成四則來源、十二篇文章、十二張 AI 插畫與六份 PDF。正文十二份 review、版型 schema、六個跨程度單字及圖片種類均通過。每日 Workflow 在 publicationStep 重試三次，仍回報 PUBLICATION_CHECKS_FAILED。

只讀診斷確認是五份 quiz-v1 測驗的第三題使用了最終 glossary 以外的單字：elementary 兩份、junior 一份、senior 兩份。原 quiz 的 sourceHash 與最終文章一致，不能只靠雜湊判斷正確。典型成因是寫稿時附帶的題目沿用原單字，而後續 glossary 修復換了詞。正文被接納後，流程沒有測驗獨立修復階段，直接嘗試發布，因此不會自行恢復。

診斷證據：`.runtime/publication-gate-build.log` 的 PUBLICATION_GATE_DIAGNOSTIC；只在受限建置中讀取，沒有公開診斷端點、匯出金鑰或 cookie。

## 修正

`lib/editorial/quiz-repair.ts` 在最終文章、最終 glossary 上單獨修測驗，再交獨立模型複核。每份測驗最多兩次；先通過原句、生詞、題型與選項的確定性檢查，才呼叫語意複核。兩者均通過才能發布；沒有移除 quizzesReady 或其他發布檢查。

每日與回補 Workflow 在最終印製前執行這個可接續階段。使用原 worker 的 lease、預算、用量紀錄與 checkpoint；跨步驟中斷會重用已付費回覆，不重新寫文章、生圖或重製草稿 PDF。仍不合格時記錄 QUIZ_REVIEW_REQUIRED，不盲目重試整個發布。

人工放置的 needs_review、手動單題重生、已鎖定測驗與正文版本不符者不會自動放行。手動單題重生明確維持 editor hold。

## 驗證

- 188 項單元／回歸測試與型別檢查通過，新增 checkpoint 接續、獨立複核否決、兩次上限及人工鎖定保護。
- 雲端合成測試會在正式稿件完成後故意破壞一份生詞題，要求只新增修題與複核兩次請求；文章、圖片、正文審核及六份草稿 PDF 必須維持原值，再自動發布。
- 真實 12/06 恢復使用一般管理員登入與既有 resume-daily API，鎖定日期與原 job；不能直接修改審核為 pass。恢復結果另記於本文後續紀錄。

## 真實恢復結果

12/06 台北時間 14:44:16 透過原管理員 API 啟動恢復 run `wrun_41M951H5Q40GT7JV5DBCP08CBK`。五份測驗各一次修復加獨立複核，14:46:06 確認全部 ready；14:46:47.562 正式以 scheduled_auto 發布同一 job，plan.error 清空。十二篇／十二圖保留，六份正式 PDF 完成，沒有重新選題、寫稿或生圖。

修復前後 jobFingerprint 都是 `236e543670828157fd3d50147420ef092f8ca700299bc2e9c34eee63ca98e60c`，驗證的是原 editions、facts、reviews 與草稿 PDF 未變；正式 PDF 仍按正常發布流程產出，並非聲稱完全沒有 Chromium 印製。測驗是唯一被改寫的學習內容。

job 已結算用量從 36 次、input 66,793／output 13,245，變成 46 次、input 79,973／output 15,401：增加十次修題與獨立複核，沒有改每日預算上限。這些是已結算回覆紀錄，不宣稱未知請求不存在或模型資源免費。

應用提交 `3278183` 對應已驗收且正式 promote 的 `daily-digest-udxsbfrid-ckm13.vercel.app`。一次性恢復腳本 `scripts/resume-approved-daily.ts` 須明確建置旗標，且鎖定日期、原 job、正式 URL 與 Supabase 專案；只呼叫既有正常登入及 resume-daily，不是新增公開恢復入口。正式今日資料以讀者 API 的下載驗證為最後依據。

讀者正式網址最後驗證通過：三程度各四篇、十二題，共十二篇／三十六題；六份彩色與省墨 PDF 全部 HTTP 200 且均兩頁。實測下載 JSON、SHA-256 與檔案大小在 `.runtime/release-today-public-smoke.json`，一併保存至本機備份 verification。沒有把這次單日真實恢復當作連續七天驗證。
