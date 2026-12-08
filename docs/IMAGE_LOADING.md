# 讀者圖片速度（2026-12-08）

使用者回報正式站圖片慢。基線：首頁約 34 KB；四張 WebP 為 56,694／77,568／58,376／111,036 bytes（1024×1024），首次 MISS 的 TTFB 約 1.79–2.55 秒、完整約 2.35–3.04 秒。重複請求會 HIT，暖快取可約 103 ms；不能把首次 MISS 說成 CDN 永遠不工作。

舊 `/api/editorial/assets/:id/web` 先依序查 asset、job，再讀已刊 release，最後下載私有 Storage，且依賴生成工作模組。讀者頁現在以 `/api/issues/:date/images/:id` 直接用頁面同一份已刊 release 驗證圖片成員，省略兩個私人 metadata 查詢。只有三版完整且已核准、非 demo／review 的期刊中，精確對應既有 web rendition 的 asset 才可讀取。Storage key 仍是原生成器的內容定址 `web-assets/:hash-web.webp`；不開放 bucket，不接受使用者提供的 Storage path。

成功圖片沿用一小時 browser cache，明確提供一小時 CDN cache 與短暫背景更新；404／儲存錯誤是 private/no-store。舊管理取圖及 print 路由未更動，未刊圖片仍須原有站主驗證與管理密碼。沒有重生、壓縮或改寫既有插畫與 PDF。

第一張可見圖 eager/high priority（單篇放大閱讀亦適用），其餘 lazy；依既有 rendition 帶上尺寸。印刷 renderer 保留原圖、原屬性與取圖路徑。沒有增加圖片最佳化轉換請求或第三方套件。

231 項單元、修改範圍 lint、production build/type 通過。`scripts/qa-reader-images.mjs` 以真實 Next 和隔離假 Storage 驗證三版路由、image bytes、零 asset/job metadata 查詢、未刊／錯期／無效 ID 在讀 Storage 前拒絕，以及 Storage 錯誤不公開快取；沒有正式資料寫入。React 元件檢查未新增 hooks、請求或 client bundle 相依。

正式部署與實際改前／改後量測仍待補錄，不能用隔離服務的速度當成正式網路改善。
