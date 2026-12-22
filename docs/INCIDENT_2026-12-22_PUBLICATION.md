# 2026-12-22 停刊：模型 403、休刊日備稿與漏刊監測

## 正式環境證據

- 調查時 main 為 `3121ac0`，正式部署 `dpl_61PzjxvmwYRsmJm1trdPq5UMcmtd`。網站 HTTP 200，最新仍為 12/11；12/14、12/17、12/20 均回報 `delayed`，12/23 為 `preparing`。
- Cron 設定仍啟用，Workflow 有持續啟動；不是新電腦關機或專案檔案遺失導致雲端停止排程。
- 12/17 `wrun_41MA0WHADZ0GMJ8GY6MF13F44Z` 與 12/20 `wrun_41MA8KQFR00GJ7HEC6ER6YB0RM` 均在台北 10:15 的 `prepareDailyStep` 失敗，確切訊息為 `MODEL_HTTP_403`。對應 NVIDIA 文字提供者的 HTTP 拒絕，發生在選題／建立期刊工作，尚未進入整期文章生成。紀錄不足以區分金鑰、帳號或模型授權何者被拒絕，不能自行認定金鑰過期。
- 12/14 `wrun_41M9S5B75W0GG4NF5EDAK7RBS5` 也在 `prepareDailyStep` 失敗，但其資料已於 12/21 到期；沒有把不完整的舊 payload 當成同一 403 的證明。
- 12/22 台北 08:00 的備稿 `wrun_41MADGSJD90GJ17ANBQ10SEH6E` 只執行 `prepareStockStep`，結果是 `{skip:'preparation_stopped'}`，整個 Workflow 卻標成 `completed`，原錯誤被吞掉。
- 本機以真正 `advanceEditionStep` 加隔離資料重現：帶有 `storyStock` 的 12/22 備稿仍被 `PUBLICATION_NOT_SCHEDULED` 攔下，模型呼叫數零。這是另一個確定的整合漏洞，不把它誤稱為所有漏刊的唯一原因。
- 原 `/api/publication-monitor` 對 12/22 回 HTTP 200／`healthy:true`，原因僅為休刊日。兩個 Codex 預警也曾因此靜默；原 watchdog 只查看下一期，沒有保留上一期漏刊狀態。

## 修正

- 自動期刊仍限制出刊日期，但私人 `storyStock` 工作允許休刊日備稿；真正發布的日期門檻保留。既有付費 checkpoints、素材、預算與重試上限不重設。
- 備稿準備失敗改以 `FatalError` 保存安全錯誤代碼，保持 `maxRetries=0`，避免把異常偽裝成成功 skip，也不增加自動模型重試。包含數字的 `MODEL_HTTP_403` 不再被轉成泛稱。
- 新增向前尋找期日的共用日期規則。健康監測在休刊日及新一期尚未發布時檢查最近的已到期期刊；舊漏刊不會因換日或準備下一期而清除。新一期完整發布後可恢復服務健康，舊刊各自的漏刊／遲刊紀錄仍保留。
- watchdog 同時巡查上一期與下一期。過期舊刊記為 `missed_deadline`，仍遵守原恢復期限，不重新製作過時新聞；下一期能獨立繼續。
- 公開狀態只新增允許的基礎設施 `errorCode`，不公開私人工作內容、原始錯誤、來源內文、URL 或帳號設定。
- 兩個既有 Codex 排程已改為先讀監測端點，即使 HTTP 503 也讀 JSON，休刊日不得忽略上一期漏刊；原頻率、目標聊天及七期停止條件保留。

## 驗證與限制

- 251 項單元測試通過。新增真實 workflow step 的休刊日備稿、發布門檻、靜默失敗、跨月日期、跨期漏刊、恢復與安全錯誤資訊測試；既有私人錯誤保護測試保留。
- 修改範圍 lint、TypeScript、完整 Webpack 建置通過。隔離 HTTP 驗證與正式部署結果於放行後補記。
- 維持 NVIDIA 優先設定，沒有擅自切到付費模型、改金鑰、重跑歷史生成或重印舊刊。模型 403 仍需提供者端授權恢復；部署程式修正不等於內容已恢復出刊。
- Vercel 一般日誌在目前可查窗口沒有紀錄，改用官方 Workflow 執行歷史核對。Production Secret 不可拉回本機，沒有用 `[SENSITIVE]` 佔位值試打正式資料庫或模型。執行資料以平台授權與既有 SDK 閱讀，只保存精簡錯誤證據。

## 發布結果

待本輪暫存 Production 驗證及放行後補記。
