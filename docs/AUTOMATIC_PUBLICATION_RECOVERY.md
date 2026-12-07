# AI 自動出刊：卡稿替補

本文件記錄 `1739649` 階段；後續已完成早期研究、並行故事、局部修復與正式部署，最新以 [AI 出刊流程](AI_AUTOPUBLISH.md) 為準。

2026-12-07。本輪目標是讓 AI 自選的日刊不因單一故事耗盡修稿機會而永久停住。09:00 仍是選題截止，12:00 仍是發布目標；沒有新增人工核准要求。

## 行為

- 僅當 `selectedBy=manual` 且已選滿四篇，排程才視為手選。四篇由 AI 選出時仍建立 `autoSelect=true` 工作，保留自動恢復能力。
- `NEEDS_REVIEW:<story>:<edition>` 表示該篇三輪既有修稿已耗盡。重新讀取相同失敗快取不會改善稿件，因此改為從原期刊已完成正文核對的 shortlist 替補該故事。
- 優先選相同席位；頭條候補再比較關注度。排除已拒絕來源、目前另外三篇及其重複事件。無同席候選時可採其他已核對故事，明確記錄降級原因。
- 原 slot 保持不變。重新提取替補來源時依原四席排序 facts，避免其餘故事的 order 或快取輸入改變。只為新故事產生三程度稿件；其餘成功稿件、原失敗回覆、未知用量與所有 checkpoint 均保留。
- 每席最多替補兩次，全工作最多四次；`storyReplacements` 保存時間、位置、舊／新來源、原失敗原因、程度與是否跨席替補。資料以原工作 compare-and-swap 一次儲存，重播不重複替補。
- 背景生成 step 在卡稿後立即處理；若整個 Workflow 已失敗，既有十五分鐘巡檢也可恢復同一工作。沒有新增平行工作或無限重試。

## 邊界

已刊期刊、歷史回補、手選工作、已組裝版本、人工修題、有效 lease、進行中的模型請求、未確認用量均不自動替補。401、預算、模型格式或網路錯誤沿用各自原有處理，不能誤當成內容問題換題。

替補不足或達上限會留下 `AUTO_STORY_SHORTLIST_EXHAUSTED`／`AUTO_STORY_REPLACEMENT_LIMIT`；沒有可用的正式 shortlist 則為 `AUTO_STORY_SHORTLIST_UNAVAILABLE`。事實、適齡、測驗及發布檢查不放寬，不把未通過稿件標為通過。

## 驗證

- `tests/automatic-story-recovery.test.ts` 注入國中稿三次複核否決，驗證原 job 自動換題、已接受的其他稿件沒有新增模型請求、文章順序保持，最後完成十二篇、三十六題及六份 PDF 記錄，並通過排程發布入口。圖片與 PDF renderer 為合成結果，不是真實外部生圖／印製驗收。
- 覆蓋手選、已刊、預算、未知用量、lease、人工修題與回補保護；同事件排除、同席優先、替補上限；儲存衝突後重播及 watchdog 恢復。
- 新增排程回歸：已存四篇 AI 選題不會被誤認成手選。

本機全套 205 項測試、型別檢查與修改範圍 ESLint 通過，紀錄 `.runtime/ai-publication-{all-tests,types,lint}.log`。`next build --webpack` 完整建置通過，Workflow 為 36 steps／5 workflows，紀錄 `.runtime/ai-publication-webpack-build.log`。工作樹依賴是指向主目錄的 junction，預設 Turbopack 因 workspace root 解析失敗；Webpack 建置另需提升權限解決 Windows `.next` 寫入限制。未為本輪修改正式建置設定；Vercel 的 Turbopack 建置尚未驗收。

## 仍未驗收

尚未部署此批修改，未重寫 12/07 刊物，未呼叫付費模型。真實 NVIDIA/Gemini 卡稿替補、連續七天準時、外部失敗通知、提早研究 shortlist、故事間有限併行與測驗／配圖失敗後的替補策略仍需另做；這批只解決自選稿件三輪修稿失敗後不會自動換題的阻塞。
