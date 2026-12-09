# Current trial cadence — 2026-12-09

The owner replaced daily publication with one issue every three days: next December 11 at noon Taipei, then December 14 and 17, anchored to December 8. Research and generation start a day before release. Off-days do not create separate issues or missed-deadline alerts. Existing daily cron entry points reuse the upcoming issue's durable workflow. The two Codex acceptance schedules now run every three days from December 11; seven consecutive real issues remain unproven. See [cadence, translation and evidence](TRIAL_CADENCE_TRANSLATION.md). Earlier daily targets below are historical.

> 2026-12-08 更新：測驗為可選學習內容，不阻擋每日／回補或人工發布；未通過的題組不公開。已移除自動出刊前修題迴圈，避免重試消耗與整期停刊。下方先前的測驗出刊門檻已被本次政策取代。

# AI 預設出刊流程（2026-12-07）

目標是 AI 自行完成每日四故事、十二篇分級稿、十二圖、三十六題與六份兩頁 PDF。人工選題是覆蓋選項，不是每日必備步驟。保留 alternating-v4 與全部既有讀者／會員／分享功能。

## 正式發布

應用提交 `a2dc373` 已於 2026-12-07 完成 Production Turbopack 建置（38 steps／5 workflows），部署 `daily-digest-m5jmfqh08-ckm13.vercel.app`，ID `dpl_3AWz3udokExn9sPuCxAZpeoPEQmm`，並 promote 至 https://daily-digest-wine-two.vercel.app 。正式首頁、About、會員入口 HTTP 200，未登入編輯室 API 401。公開狀態 API 確認 12/07 原刊仍於 16:14 發布、12／12／36／6 且六份兩頁，未重寫；12/08 為 not_due、截止台北 12:00。

Production build 只讀稽核確認 12/08 autoEnabled=true、06:30 研究、09:00 鎖題、12:00 發布，Gemini 備援仍為 gemini-3.6-flash；每日、每週單字與十五分鐘巡檢 Cron 均保留。證據 `.runtime/ai-release-{deploy,build,promote}.log`。

本對話已建立 ACTIVE 的 Codex 每日 11:10 預警（`109fde7e-f47f-479d-984b-7e46dea23c66`）及 12:10 出刊核對（`8b6c558e-af41-471c-81b4-3dac706d1c9d`），從 12/08 起，只讀出刊狀態；連續七期完整準時才停用。這是此裝置的 Codex Scheduled 排程，未新增電子郵件服務。七天驗收尚未達成。

## 時程與選題

- 每日 Workflow 在台北 00:00 由原 Cron 建立；06:30 研究候選，09:00 鎖題，12:00 發布。研究時間從選題截止前 150 分鐘推算，自訂時程仍保留。
- 使用六小時內、相同期別／來源設定的已查證 shortlist，09:00 不重做整輪模型研究。早期研究失敗會記錄原因，09:00 再研究。手選未滿四篇的既有選項仍保留，再由 AI 補足。
- 重要性 >=4 的公共新聞不因故事感低被直接淘汰。先鎖定合格頭條，再比較其他三席多樣性；整體出版社分數不能擠掉頭條。
- `selectionAudit` 與既有 `rejectedHeadlines` 保存入選／候補與未通過證據的原因。仍限已讀正文、通過獨立核對的候選，不能拿標題湊刊。

## 生成與恢復

- AI 日刊的四個故事各有獨立 persisted job，同時最多兩個。每個故事完成三程度稿件後即可製作其三張圖；其他故事的失敗不會清掉成功結果。
- 子工作與父工作使用原有每日共同預算；各自保存 lease、未知用量、有限重試與 Gemini 備援。主工作按原席位收集 checkpoint，不重寫已成功稿件；用量以差額彙總，重播不重複計數。
- 三輪修稿失敗時，父工作以已查證候補替換該故事；其他已完成故事及配圖沿用。每席最多兩次、全工作最多四次，原因與替補來源保留。
- 複核能定位到段落時只修改該段，保留標題、其他段落與單字；再跑完整確定性檢查及獨立複核。不能定位、或整體程度不符時才沿用完整修稿。
- 單字與單字題聯動修復。測驗錯誤能定位到題號時，伺服器只採用該題的修改，其他題目保留；仍需獨立複核。
- 十二篇組裝完成後沿用原六份審核 PDF／六份正式 PDF 與發布鎖定；不回溯重製舊刊。
- 巡檢仍每十五分鐘執行、恢復啟動最多兩次；逾期工作當天可繼續有限恢復，不再於 13:00 永久停止。預算、未確認用量、事實與人工阻擋不會被放行。

## 觀測與通知

- 私有 `modelAttempts` 記錄每次步驟的用途、供應商、起迄、成功／失敗與結算回應數。子工作個別留存，不依賴會截短的文字 log。
- `scripts/audit-production.ts` 僅在明確 Production build flag 與正確 Supabase 專案下讀取時程、選題與用量摘要，沒有生成或發布寫入。
- 公開 `/api/publication-status?date=YYYY-MM-DD` 只回傳出刊狀態、實際發布時間、是否準時與完整性數量；不公開內容、帳號、工作編號、模型錯誤或金鑰。供明日與後續排程驗收。
- Codex 本對話安排截止前預警及午間核對，連續七期準時完整後停止。這是 Codex 通知，未聲稱已設定郵件或其他第三方通知服務。

## 本輪證據與限制

全套 222 項測試、TypeScript、修改範圍 ESLint 通過；最後局部修題修改另有 62 項針對性回歸通過。

`DD_QA_DEV=1 DD_QA_AUTOMATIC=1 node scripts/qa-news-workflow.mjs --api-only`：真實 Next／Workflow／Chrome PDF，隔離 RSS、模型與 Supabase。沒有手選，由排程自行研究一次 shortlist；注入 429、未知網路用量與某稿三輪否決後自動恢復、替補，完成十二篇、十二圖、三十六題及六份實際兩頁正式 PDF。五個子工作含一個被替換的故事；原有成功結果沿用。證據 `output/news-workflow/automatic-proof.json`、`.runtime/automatic-http-qa.log`。

合成時鐘刻意置於 14:00，驗收的是延遲仍能恢復且不冒稱準時，不能列為真實準時日。真實 NVIDIA/Gemini 全流程與連續七天準時結果，要由部署後每日實際出刊驗證。
