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

## 驗證

- 257 項測試、修改範圍 lint、TypeScript 及完整建置通過。
- 真正 Next HTTP 的隔離測試同時通過 Gemini-only（沒有 NVIDIA key）及 NVIDIA 設定，涵蓋翻譯、快取、圖片隔離及跨期漏刊監測；沒有正式模型用量。
- 新增只可由平台帳號啟動的內部文字探測 Workflow：一次小型結構化請求、每個 receipt 不重複、每日最多三個 receipt、共用正式預算，沒有公開 app endpoint。伺服器 Secret 留在 Production。
- 另提供內部有上限的既有出刊巡檢入口，供切換後安全接手等待中的舊 Workflow；不清除 paid checkpoints、健康恢復上限或未知用量。

正式金鑰探測、放行及實際備稿結果待本輪驗證後補記。不能把單元測試或連線探測當成整期已準時出刊。
