# Gemini 文字主力與 NVIDIA 備援（2026-12-22）

使用者因 NVIDIA key 不好用，授權改以既有 Gemini key 為主力、NVIDIA 為備援。Vercel 正式環境的 `GEMINI_API_KEY` Secret 仍存在；換電腦造成的本機設定缺漏，不代表雲端金鑰已消失。

## 路由與設定

- `WEB_TEXT_PROVIDER=google`、`GEMINI_MODEL=gemini-3.6-flash` 已設為 Production Config；金鑰維持原 Secret，不拉回本機、不重建。
- 選題、來源核對、三程度寫稿／複核、編輯作業及按需中文翻譯統一經 `lib/providers/routed-text.ts`。既有 NVIDIA 的 `WRITER_MODEL` 等值不會被送往 Google 端點。
- NVIDIA 為文字備援，沿用 `LLM_API_KEY` 與預設 NVIDIA 文字模型。這一輪切換文字路徑；插畫仍使用既有圖片設定，已刊文章、圖片及 PDF 不重製。
- 為保留舊離線 CLI 的相容性，網站設定獨立使用 `WEB_TEXT_PROVIDER`；舊 CLI 的 `LLM_PROVIDER` 不改動。
- Google 保持低思考設定，使用原有相容端點及結構化 schema；不加入格式修復迴圈。

## 預算與續作

- 主力明確回 HTTP 400／401／403／404／429 時，最多嘗試一次備援。兩邊都失敗時保留主力錯誤，不讓 NVIDIA 的 403 掩蓋 Gemini 原因。
- 網路／5xx 用量未知時，不直接另買一次請求；沿用原本有上限的用量對帳與續作，再使用備援。所有已成功 checkpoint 保留。
- 明確拒絕的 4xx 記為 declined，仍保留 calls、tokens 與保守成本，不重設預算。未知用量保護維持。
- 沒有調高原日預算、模型次數或 token 上限。Gemini 沒有明確費率設定時，保守以每百萬輸入 US$1.50／輸出 US$7.50 估算，已涵蓋公告的 2027 調價，避免付費主力因缺費率而失去美元上限；這是預算估價，並非帳單金額。[Google 價格](https://aistudio.google.com/docs/pricing#gemini-3.6-flash)。
- 備稿控制記住供應商／模型路由；NVIDIA 當日研究失敗後，切換 Gemini 可獲一次新路由嘗試。CAS 防止並行重複，不繞過進行中工作、未知用量或原有預算。

## 瘦身與容錯改造（2026-12-22 晚間）

正式觀測到 12/22 12:00 選題消耗 61,478 tokens、12:05 圖片因 `NVIDIA_IMAGE_MODEL` 設定觸發 `IMAGE_PRIORITY_CONFIG`，以及 16:00 Gemini 帳戶預付額度耗盡回傳 `MODEL_HTTP_402` 後，依使用者指示優先完成以下瘦身與容錯改造：

- **文字模型改採 Flash-Lite**：`lib/providers/google.ts` 白名單加入 `gemini-3.5-flash-lite`（US\$0.30 in / US\$2.50 out）與 `gemini-3.1-flash-lite`（US\$0.25 in / US\$1.50 out），`lib/editorial/web-budget.ts` 依實際型號套用準確費率；Production 建議設定 `GEMINI_MODEL=gemini-3.5-flash-lite`。
- **選題 2 步驟精簡（`compact: true`）**：備稿、每日排程與編輯室選題改為精簡模式：48 篇短摘要初篩 10 篇（1 次）→ 讀正文（2,400 字元）單批評選 10 篇（1 次）→ 程式本地核對原文段落、數字與適讀性，省略對落選稿的二次模型複核與修補迴圈。入選 4 篇仍保留完整來源事實核對與三程度獨立複核。
- **每日預算與 HTTP 402 防呆**：真實備稿選題傳入 `liveBudget: true` 納入正式每日預算；`HTTP 402` 歸類為 `declined`（保留次數與保守成本，不再誤記為 `unknown` 鎖死 `USAGE_RECONCILIATION_REQUIRED`）。
- **每故事 1 張共用插畫（每期 4 張）＋ NVIDIA 優先／Gemini 自動備援**：每篇故事僅生成 1 張全年齡適讀概念插畫，自動套用至小學／國中／高中三版；`image-config.ts` 自動 `.trim()` 避免尾端空白造成 `IMAGE_PRIORITY_CONFIG`。先嘗試免費 NVIDIA（`black-forest-labs/flux.2-klein-4b`），若遭 403／設定錯／逾時等失敗且非預算耗盡，自動備援至 Google `gemini-3.1-flash-lite-image`（404 則切 `gemini-3.1-flash-image`）。
- **斷點續跑與選題重用**：備稿若三版文字已完成（`storyPrepared: true`）僅生圖失敗，下次備稿直接沿用原稿補圖不重寫；排程備援若 24 小時內已有有效備稿選題池，直接複製重用零模型呼叫。

## 驗證

- 正式 Gemini Secret 先前已驗證可用：`wrun_41MADRH9C10GM8QAHN0616T9VP`（`ready`、`gemini-3.6-flash`、52 in / 5 out）。
- 瘦身改動後全套單元測試（262/262，含 `tests/lean-pipeline.test.ts` 新增測試）、修改範圍 ESLint、TypeScript 與完整 Next.js production build 通過。
- 尚未重新啟動付費生成或宣稱 12/23 已出刊；待使用者確認 Gemini 預付額度、更新 Vercel 環境變數並部署後再進行單篇備稿實測。
