# 核准的 PDF 模板（2026-11-29）

後續四篇故事的 PDF 使用 `alternating-v4`。本次只更新產生程式，不改寫 Supabase 舊刊、既有 PDF、發布日期或歷史出刊紀錄。新建新聞工作會記錄這個模板版本。

## 版面

- A4 兩頁，每頁兩篇；左右交錯：首篇左文右圖、次篇左圖右文。
- 每頁都有 DAILY DIGEST 頁首與程度資訊，頁首不放公司 Logo，也沒有 by DayDay。
- 完整原圖依原比例呈現，不裁切、不壓成橫條。
- 小學單字在正文下；國中、高中單字在圖片下。保留全文、單字中文與英文釋義、來源與授權連結。
- 正文字級為 14 / 12.5 / 11.5 pt，最低門檻為 13 / 12 / 11 pt；不以縮字或截字掩蓋溢出。
- 頁尾放 27 mm 寬的 DayDay Inc. Logo，距底邊 2 mm，另有日期、程度與頁碼；背景沿用紙色，不用實心色塊。黑白版使用白紙與灰階圖片。

## 唯一模板與正式入口

`lib/pdf/alternating-layout.mjs` 負責共用 HTML / CSS；`lib/render.mjs` 對四篇內容選用此模板，舊八篇模式保留。

`lib/pdf/vercel.ts` 是 Vercel 正式 PDF 引擎，沿用隔離瀏覽器、受限資產路由、Supabase 上傳、檔案雜湊及完成檢查點。`scripts/render.tsx` 的離線產生流程也共用同一模板。

`lib/pdf/options.mjs` 關閉 Chromium 原生頁首／頁尾並設定零頁邊距，讓模板提供完整紙色、重複頁首與頁尾。不得恢復原生頁尾或在 PDF 產生後重寫內容串流。

`lib/pdf/print-checks.mjs` 檢查兩頁、每頁兩篇、完整圖片比例、交錯方向、單字位置、每頁頁首、頁尾 Logo、距離與內容溢出。圖檔錯誤或超版必須失敗，不能用裁圖、縮字或分類圖示悄悄替代正式插畫。

## 重現驗證

使用 Node 24、已安裝的 Chrome（`DD_CHROME`）及含 pypdf 的 Python（`DD_PYTHON`）：

```powershell
node --import tsx scripts/preview-alternating-pdf.mjs 2026-11-27
```

這會讀取既有公開稿件及圖片（優先使用本機樣本快取），將測試副本交給正式後端引擎，輸出三程度 × 彩色／黑白六份 PDF。上傳回呼改存本機，不寫雲端、不呼叫模型、不發布、不覆蓋舊刊。暫存測試圖片會清除。

產物在 `output/pdf/approved-template-check/`，包含六份 PDF、HTML、DOM 檢查結果、全文與嵌入字體驗證。另會注入裁圖、缺少頁首、超長文章、小字、錯誤單字位置，確認版面檢查能攔下錯誤。`--check-output` 可只複核同目錄已產生的 PDF，不重印。

修改模板後須檢查三種程度的實際 PDF 畫面，不能只看 HTML 或產生成功。此工具不代表排程自動出刊已另行修復；先前斷刊的恢復與狀態問題仍應獨立追查。
