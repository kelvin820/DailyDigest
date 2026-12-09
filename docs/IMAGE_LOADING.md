# 讀者圖片速度（2026-12-08）

使用者回報正式站圖片慢。基線：首頁約 34 KB；四張 WebP 為 56,694／77,568／58,376／111,036 bytes（1024×1024），首次 MISS 的 TTFB 約 1.79–2.55 秒、完整約 2.35–3.04 秒。重複請求會 HIT，暖快取可約 103 ms；不能把首次 MISS 說成 CDN 永遠不工作。

舊 `/api/editorial/assets/:id/web` 先依序查 asset、job，再讀已刊 release，最後下載私有 Storage，且依賴生成工作模組。讀者頁現在以 `/api/issues/:date/images/:id` 直接用頁面同一份已刊 release 驗證圖片成員，省略兩個私人 metadata 查詢。只有三版完整且已核准、非 demo／review 的期刊中，精確對應既有 web rendition 的 asset 才可讀取。Storage key 仍是原生成器的內容定址 `web-assets/:hash-web.webp`；不開放 bucket，不接受使用者提供的 Storage path。

成功圖片沿用一小時 browser cache，明確提供一小時 CDN cache 與短暫背景更新；404／儲存錯誤是 private/no-store。舊管理取圖及 print 路由未更動，未刊圖片仍須原有站主驗證與管理密碼。沒有重生、壓縮或改寫既有插畫與 PDF。

第一張可見圖 eager/high priority（單篇放大閱讀亦適用），其餘 lazy；依既有 rendition 帶上尺寸。印刷 renderer 保留原圖、原屬性與取圖路徑。沒有增加圖片最佳化轉換請求或第三方套件。

231 項單元、修改範圍 lint、production build/type 通過。`scripts/qa-reader-images.mjs` 以真實 Next 和隔離假 Storage 驗證三版路由、image bytes、零 asset/job metadata 查詢、未刊／錯期／無效 ID 在讀 Storage 前拒絕，以及 Storage 錯誤不公開快取；沒有正式資料寫入。React 元件檢查未新增 hooks、請求或 client bundle 相依。

## 正式發布與量測

來源 `be11821e52aa049f02287bba9cdd5275efc15f6f` 已上 main。已核對 stage 的真實四張圖、內容雜湊及 CSS，promote 最後的 staged Production `dpl_ECXCap2vap5J8di6dpm6JQGPpGWT`。最終相同 Git-main 來源 READY 部署為 `dpl_G5EGqqBzdXK3DQaETUjq2ymr6B66`（`daily-digest-iq2v74qv3-ckm13.vercel.app`，至 READY 約 35 秒）。正式網址 https://dailydigest.win ，15 分鐘 error 查詢零筆。

同一正式網域、同一期四張圖片，對新／舊路由各帶唯一 query 進行並行 MISS 比較，先載入首頁以符合一般閱讀的 release cache 前提。舊路由 TTFB 中位數 **2517.5 ms**，新路由 **1163 ms**（約減少 54%）；新路由四張為 916–1976 ms。後續四張原始 URL 均 HIT，TTFB 為 45–66 ms，中位數 **52.5 ms**，完整下載 65–90 ms。這是本次單地點小樣本，不是所有地區、網路或整頁 LCP 保證；首次未命中仍有 Storage／網路成本。

四張新／舊圖片與修改前檔案的 SHA-256 全部一致。12/08 小學彩色 PDF SHA-256 仍為 `32915dbe600d4b110a8487e05e4c462983348ab1ab7e9eb030181ace7ea6bfbe`；未刊 ID 在正式新路由回 404、private/no-store。隔離服務證據 `.runtime/reader-images-qa.json`，正式比較 `.runtime/image-production-comparison.json`，原始基線 `.runtime/image-before-measurements.json`。

真實瀏覽器驗證 1280×900 與 390×844：四張 naturalWidth 均 1024、載入成功；顯示尺寸約 531×319 與 335×201，保持 5:3 裁切，主圖 eager/high、其餘 lazy，零 console error。新增的 intrinsic dimensions 配合 CSS height:auto，避免手機比例被 HTML height 屬性拉長。驗證後已還原 viewport。這一輪未操作已讀、收藏、測驗或管理密碼。
