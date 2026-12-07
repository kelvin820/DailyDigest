# Daily Digest 接手入口

2026-12-07 站主權限已上正式站（`4584b0d`）：公開頁尾移除管理連結，入口改放在指定站主登入後的「我的帳號」。管理頁與 API 都要求 Supabase 驗證的已確認站主 email，再加既有管理密碼；cookie 綁定站主 UUID，單獨知道密碼或持有舊 cookie 不能進入。Cron／內部 PDF／既有短效機器授權保留。209 項單元、站主／缺少設定／讀者同步／公開頁與目前出刊 workflow 驗證通過；另有舊編輯 PDF 續作上傳次數斷言失敗，未宣稱全數回歸通過。詳見 [站主權限](EDITOR_OWNER_ACCESS.md) 及 [部署交接](PUBLIC_SITE_RELEASE.md)。

2026-12-07 使用者已授權改以正式站進行私人帳號驗收。`cf41463` 已整合 `d69dbb8` 出刊恢復修正及最新關於頁文案，並發布至 https://daily-digest-wine-two.vercel.app 。帳號啟用但只允許使用者提供的私人 email；公開註冊、付款及公開聯絡信箱繼續延後。206 項測試、正式 build、隔離登入／雙裝置同步、公開頁面與既有內容雜湊檢查通過；真正的正式站郵件登入及跨裝置驗收仍待使用者依 [驗收計畫](READER_ACCOUNT_ACCEPTANCE.md) 完成。部署證據見 [讀者網站交接](PUBLIC_SITE_RELEASE.md)。下方較早的「只更新測試版／正式帳號未啟用」記錄保留為歷史，不代表目前狀態。

2026-12-07 讀者網站整理：產品名統一為 Daily Digest by DayDay；首頁導覽移除編輯／審核，管理入口收於頁尾摺疊區或直接 `/editor`。審核頁不論帳號開關均需管理員解鎖；新增關於、內容聲明、隱私與使用說明。公開聯絡信箱尚未決定，不可把測試信箱直接公開。功能、驗證及正式開放前事項見 [讀者網站交接](PUBLIC_SITE_RELEASE.md)。本批只更新測試版，不能視為公開帳號或收費已上線。

2026-12-06 讀者帳號施工：訪客單一本機讀者、免費最近 7 天、付費全歷史、電子郵件登入與跨裝置紀錄已在 codex/reader-accounts 實作。**正式帳號功能尚未啟用**，須先完成 Supabase Auth/SMTP 與增量資料庫更新；詳見 [帳號交接](READER_ACCOUNTS.md)。不要把本機合成登入測試當成正式寄信成功。

2026-12-06 選題正式整合：已經使用者批准切換新版新聞來源、跨媒體關注度與 Ultra 選題模型，保留 main 的閱讀、分享及獨立每週單字功能。入口見 [選題交接](NEWS_SELECTION.md)。當日斷刊另查明五份測驗未跟上最終單字表，修復與恢復紀錄見 [12/06 發布事故](INCIDENT_2026-12-06_QUIZ_PUBLICATION.md)；不可繞過測驗檢查或重做整份稿件。

2026-12-06 第三批：分享連結／方形分享圖、今日完成卡與每週生詞 PDF，見 [分享與列印說明](SHARING_PRINT.md)。這批不使用模型、不重製已刊報紙；詞表有專用週日 Cron，只啟動詞表 workflow，13:00 整理當週已刊內容。

2026-12-05 第二批：新工作加入 36 題理解測驗、獨立修題／核准、背景單題重生；讀者端新增作答成績與瀏覽器朗讀，審核區新增分級指標。舊刊不補題、不重印。契約、發布鎖定、用量恢復與測試限制見 [學習工具說明](LEARNING_TOOLS.md)。

2026-12-05：已實作核准改善計畫首批的閱讀打卡、跨程度完成、生詞本與十張上限的隔日複習、每週回顧及歷史推薦。資料依三個本機讀者分開；舊已讀 key 保留且不補造時間；無模型呼叫或 PDF 模板改動。施工隔離、資料契約、驗證及後續範圍見 [閱讀功能說明](READER_LEARNING.md)。這不是其他分支的短文／選題改善，也不是測驗、會員或 PWA 已完成的聲明。

2026-11-29 最新：斷刊、審核唯讀、背景發布與速度修正見 [事故調查](INCIDENT_2026-11-29_PUBLICATION_SPEED.md)。18 日缺七圖、26 日未建立工作，不能當作 PDF 重試問題；不應為了排查而重新呼叫模型。

2026-11-29：已核准雙頁交錯 PDF 版型，後續出刊採用 `alternating-v4`；舊刊 PDF 不重製。版型、測試與維護入口見 [PDF 模板說明](PDF_TEMPLATE.md)。

2026 年 11 月 21 日更新。接手請先讀這兩份最新文件：

1. [開發待辦與接手順序](TODO.md)：已完成／未完成、最後七張補圖、圖片政策、文字三版批次方向及必要驗證。
2. [流程與系統架構](ARCHITECTURE.md)：Vercel 排程、即時選題、生成、Supabase、PDF、發布及成本恢復。

本機在 `C:\Users\User\Documents\ChatGPT\Daily Digest`。本次提交納入 DayDay Inc. 品牌、圖片相近接受規則及交接文件；最新 commit 請用 `git log -1` 查核，品牌入口與本機備份恢復方式見 [BRANDING.md](BRANDING.md)。日常已遷到 Vercel／Supabase，不能把下方「尚未部署」「八篇」「先設定 GitHub key」等歷史文字當作目前狀態。七期歷史試刊仍差 18 日的七張圖，不能宣稱全數完成。

本機完整性清單與可攜原始碼備份位於 `output/handoff/`。備份排除實際金鑰、依賴安裝目錄與雲端資料，保留必要字體、靜態資產和原 PDF 參考。

## 歷史交接內容

2026-11-20 接手：最新工作是 Vercel 網頁編輯室，先讀 `WEB_EDITORIAL.md` 和 `STATUS.md` 最上方。以下原交接包含過時的分支、部署、八篇及憑證待辦。使用者已在 Vercel 設定 NVIDIA、Supabase service role 與管理密碼；不可要求重新貼金鑰，也不可把日常生成導回 GitHub。

工作目錄：本 source archive 的 dayday-daily-digest。本地分支 codex/continue-dayday，追蹤 origin/main；已推送備份至 https://github.com/kelvin820/DailyDigest 。私人靜態 DEMO 已發布至 https://dayday-digest-demo.kelvin820.chatgpt.site ，正式 Next.js／真實出刊尚未部署。

先讀 STATUS.md、SETUP.md。NVIDIA 已決定，初始 Nano 型號已配好；下一步是安全設定使用者現有 key 與 Supabase／Vercel，以及 GitHub runner 設定，再做真實出刊與三期試讀，不能把 DEMO 或合成 DB 測試算作成功。

保留原 M1 的主題、24 篇虛構稿與字體授權。原始 public、output 曾分包；本輪 source archive 重新包含 public，review archive 不重複字體，以免超過單檔 32 MiB。PDF 自帶字體；可直接審閱。

測試入口：pnpm typecheck/lint/test/build、node scripts/test-db.mjs、node scripts/qa-offline.cjs、node scripts/qa-print-failures.mjs、node scripts/qa-app.mjs。證據保存在 output；GitHub 初次備份的兩次 CI 均已通過並上傳 artifact。表頭字型試作見 MASTHEADS.md。

已知尚待工程／live 決策：來源個別權利與供稿多樣性、分類配額例外 UI、真正照片／private image transport、Supabase 服務層角色測試、NVIDIA 真實 JSON 與 CEFR 校準、價格與執行時間、部署 URL、三期家庭觀察。現有嚴格門檻會在這些條件不足時停稿，不假造成功。

最新優先順序：使用者目前僅開發者一人，家長帳號／密碼延後。已實際完成 NVIDIA 單篇三版比較；先看 NVIDIA_PREVIEW_RESULT.md 與 /nemotron/ 預覽，再逐步處理完整八則、真實來源、服務層權限與正式 Vercel。Key 已在 GitHub Secret，不需再次詢問或要求貼出。
