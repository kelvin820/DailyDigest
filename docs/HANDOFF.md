# 2026-12-22 Gemini 主力切換

使用者要求 Gemini 主力、NVIDIA 備援。正式 `GEMINI_API_KEY` 仍存在，已新增 `WEB_TEXT_PROVIDER=google` 與 `GEMINI_MODEL=gemini-3.6-flash` Config；文字路徑統一路由、原預算不提高，NVIDIA 插畫設定及已刊資產保留。257 項測試、lint、型別、建置及雙供應商隔離 HTTP 通過；真實雲端金鑰與部署結果見 [Gemini 主力交接](GEMINI_PRIMARY.md)，不能先宣稱出刊恢復。

# 2026-12-22 停刊修復

最新已刊仍為 12/11，12/14、12/17、12/20 漏刊。正式 Workflow 已確認 12/17／12/20 在 `prepareDailyStep` 遭 NVIDIA `MODEL_HTTP_403` 拒絕；另重現休刊日備稿誤受出刊日限制。已修正備稿門檻、錯誤被當作成功 skip、休刊日漏刊誤報正常及巡檢跳過舊刊；251 項測試、lint、型別及建置通過。發布與未完成的模型授權恢復以 [本次事故交接](INCIDENT_2026-12-22_PUBLICATION.md) 為準；不能宣稱模型 403 已修復或 12/23 已準時。

`main@9e20c68` 已正式上線，最終部署 `dpl_DuXLbPbSMkHfLiBDXUYRRgGn3rN2` READY。正式監測正確回 503，三期保存的計畫均回 `MODEL_HTTP_403`；首頁 200、舊 PDF 雜湊不變。兩個 Codex 預警已更新。下一步為 NVIDIA 存取權限確認及有上限的真實備稿驗收，不能以讀取模型清單成功取代生成驗收。

# 2026-12-09 分散備稿整合（已合併三天週期）

使用者改為三天一期；優先免費 NVIDIA。實作、節流、庫存及限制見 [STORY_STOCK.md](STORY_STOCK.md)。實測 NVIDIA 兩次請求完成三程度（2,022 input／362 output tokens），未用 Gemini。244 項測試通過，之後簡化輸出與恢復修改另有七項針對性驗證。

不再要求在出刊當日才選題與寫稿；單字、測驗、PDF 不阻擋文章。三天週期已合併網站結構對話的 `dfed0ef`，下一期 12/11，之後 12/14、12/17；保留按需中文翻譯與閱讀、圖片功能。庫存尚未齊全時每小時檢查，到截止前兩小時才允許補題。備稿程序正常三次文字請求（一次來源核對＋三程度一起寫／一起複核），不生成單字或測驗。

# 2026-12-09 試營業改為三天一期

使用者確認下一期 **12/11 台北中午**，之後 12/14、12/17。提前一天研究與建稿；休刊日不另產生新一期。閱讀頁新增預設關閉的中文翻譯，按需生成並依原文快取。此政策取代下方歷史的每日出刊承諾；細節、驗證及既有 PDF 缺漏見 [試營業排程與翻譯](TRIAL_CADENCE_TRANSLATION.md)。

已正式上線 `main@dfed0ef`，最終 READY 部署 `dpl_EFSPgSzSiaGKay9ZvoFsudxyUNNy`。237 項測試、lint、建置、隔離 HTTP 與真實翻譯／手機版檢查通過，舊 PDF 雜湊未變。兩個既有 Codex 唯讀排程已更新自 12/11 起每三天 11:10／12:10；未觸發新一期付費生成，12/10 提前準備與 12/11 真實準時仍須觀察。

# 2026-12-09 文章優先出刊

- 出刊必要條件為三程度共 12 篇正文及配圖。單字與測驗可缺；審核稿與正式 PDF 不再是文章發布前置條件。
- PDF 使用獨立 Workflow，發布後逐程度製作；成功檔案立即附加到已刊 release，失敗保留原因並停止，不會下架文章，也不會自動重試。保留原稿、圖片、發布時間及 alternating-v4，舊刊不回溯重印。
- 舊 PDF_OVERFLOW 工作可沿用已完成文章直接續發；巡檢允許一次文章優先的遷移續跑。
- 閱讀頁只提供已完成檔案，其他顯示尚未完成；健康檢查只以文章與圖片是否完整判斷停刊，PDF 數量仍如實顯示。
- 232 項測試通過；新增測試驗證零 PDF 可發布、背景失敗保留文章、成功檔案逐份補上且不增加 LLM 用量。

# 2026-12-08 出刊優先：測驗不再擋文章

- 使用者明確要求文章每天出刊；每日與回補不再執行出刊前的自動修題迴圈。
- 正文、來源、事實審核、配圖與 PDF 保留既有檢查；測驗不是 canPublish 的條件。發布時只複製與最終正文一致且通過的測驗，失敗／缺漏題組不公開，原工作與付費 checkpoint 不變。人工核准可在測驗未完成時繼續；仍鎖定核准版本以避免競態。
- 巡檢對舊 QUIZ_REVIEW_REQUIRED、稿件已可發布且已達恢復上限的工作，額外允許一次續發，不清空次數、不重新寫稿或修題。
- Checkly 改以 12 篇／12 圖／6 份兩頁 PDF 判斷出刊完整性；題數如實回報但不作失敗條件。原 30 分鐘頻率、免費帳號不變；兩個 Codex 唯讀驗收排程已同步此條件。
- 驗證：229 項測試通過，型別檢查通過；應用提交 `63af56f` 已正式 promote，部署 `daily-digest-kvrh84bgm-ckm13.vercel.app`（`dpl_FCs4aRjxU713DgwpRkExryrGhmE3`）。12/08 台北 14:48:54.342 正式發布：12 篇、12 圖、33 題、6 份兩頁 PDF；一份未過題組未公開。仍是遲刊，不宣稱七天準時驗收通過。

# Daily Digest 接手入口

2026-12-08 圖片首次載入修正已上正式站，來源 `be11821` 保留最新出刊更新。讀者用已刊 release 驗證取圖，省掉 asset/job 兩次私人查詢；首圖優先、其餘 lazy，印刷原圖不變。231 項測試、隔離 HTTP／權限、正式 build、桌機／手機與正式內容雜湊通過。同四張圖的 MISS TTFB 中位數約 2.52→1.16 秒，HIT 約 0.05 秒，屬本次小樣本。證據及限制見 [圖片速度](IMAGE_LOADING.md)。

2026-12-08 正式網域已改為 https://dailydigest.win ，誤拼 `dialydigest.win` 與 www 均 308 導回正確根網域。Cloudflare DNS／HTTPS、新站 Google 真實登入、原閱讀紀錄讀回與 owner 管理密碼門檻均已驗證；227 項測試通過，來源 `e55a7fb` 已上 main。舊 Vercel 網址仍可用，雙裝置驗收統一改用新站。完整部署與設定見 [正式網域](CUSTOM_DOMAIN.md)。

2026-12-08 使用者已完成 Google 真實登入，管理入口可見；瀏覽器確認「已同步到帳號」，Supabase UID 沿用原會員。下一步優先完成雙裝置／離線／登出與複習同步驗收，實際管理密碼解鎖另待本人測試。當前順序見 [待辦](TODO.md)；下方「首次授權待完成」為稍早階段。

2026-12-08 Google 登入已部署至正式站，來源 `4994f02` 保留遠端最新 `dde1726` 的自動出刊修正。Google／Supabase provider 與站主唯一測試帳號已核對，224 項單元測試與正式建置通過，公開頁／匿名保護檢查及錯誤查詢通過。真實流程已到 Google 首次個人資料授權，待使用者按「繼續」後核對回站、原帳號 UUID 與雙裝置同步；不能先宣稱完整登入驗收成功。公開註冊／付款仍延後。部署及接續步驟見 [Google 登入](GOOGLE_LOGIN.md)。

2026-12-07 站主權限已上正式站（`4584b0d`）：公開頁尾移除管理連結，入口改放在指定站主登入後的「我的帳號」。管理頁與 API 都要求 Supabase 驗證的已確認站主 email，再加既有管理密碼；cookie 綁定站主 UUID，單獨知道密碼或持有舊 cookie 不能進入。Cron／內部 PDF／既有短效機器授權保留。209 項單元、站主／缺少設定／讀者同步／公開頁與目前出刊 workflow 驗證通過；另有舊編輯 PDF 續作上傳次數斷言失敗，未宣稱全數回歸通過。詳見 [站主權限](EDITOR_OWNER_ACCESS.md) 及 [部署交接](PUBLIC_SITE_RELEASE.md)。
2026-12-07 正式上線：`a2dc373` 的完整 AI 主流程已通過 Production Turbopack build 並 promote，正式域名為 https://daily-digest-wine-two.vercel.app ，部署 `daily-digest-m5jmfqh08-ckm13.vercel.app`。已核對明日自動 06:30／09:00／12:00 時程及三個 Cron，保留舊刊與帳號／owner 保護；Codex 11:10 預警與 12:10 核對已建立。證據及尚未完成的真實七天驗收見 [AI 出刊流程](AI_AUTOPUBLISH.md)。下方「尚未部署」為本日較早施工歷史，以本段為準。

2026-12-07 AI 全流程改善：已整合正式 `4584b0d` 的會員與 owner 保護。加入 06:30 提早研究、09:00 沿用有效候選、頭條先決、兩個獨立故事併行與提前配圖、局部段落／題目修復、用途耗時記錄及公開出刊狀態。222 項全套測試與 62 項最後針對性回歸通過；真實 Next／Workflow／Chrome PDF 的 AI 無手選隔離流程已成功恢復並發布。部署與每日驗收以 [AI 出刊流程](AI_AUTOPUBLISH.md) 及本輪最後紀錄為準；不可把合成時鐘驗收當作真實準時。

2026-12-07 AI 自動出刊施工：修正四篇 AI 選題被誤認為手選的判斷，加入三輪修稿失敗後的單故事自動替補，保留其餘成功稿件與全部付費檢查點；同時接入背景 step 與出刊巡檢。205 項測試、型別、修改範圍 lint 及完整 Webpack 建置通過；工作樹 junction 導致預設 Turbopack root 解析失敗，雲端建置仍待驗收。規則與限制見 [AI 卡稿替補](AUTOMATIC_PUBLICATION_RECOVERY.md)。此批尚未部署，不能宣稱連續準時出刊已完成。

2026-12-07 接手盤點：GitHub `main`、`codex/story-selection-integration` 與本機 HEAD 均為 `d69dbb808830ff478a3aefd49c932d2287a890d8`。正式域名經 Vercel CLI/API 唯讀查核，指向 READY 的 `daily-digest-nwo5fz936-ckm13.vercel.app`（`dpl_238DgihBL5HfFyc4XZsdJHghegFq`，來源 `main@d69dbb8`）。連接器回 403/404，改用現有 CLI 授權成功核對；沒有重新部署。主目錄仍在 compact-reading-preview，reader-accounts 工作樹保留，未切換或合併其他分支。

本輪只修復編輯室「已有成功稿件仍顯示零篇」：整批 editions 尚未組裝時，從既有 accepted checkpoint 計算已複核篇數，驗證雜湊與稿件／複核結構，依故事與程度去重；完整期刊直接使用 editions。只讀 API 回傳數量，不回傳 checkpoints，不觸發模型、PDF 或工作續跑。此修正尚未提交／部署，不能當作正式站已生效。

本輪驗證：`article-progress-regression.log` 的 30/30 通過，涵蓋新進度計數、learning-tools、NVIDIA 及 news-editorial；型別檢查、修改範圍 ESLint 與 `git diff --check` 通過（紀錄在 `.runtime/article-progress-{regression,types,lint}.log`）。未為此重跑全部已驗證測試或付費生成。

原有未提交的 schema 傳送調整與單字／測驗同步修復均保留，未混入正式發布。審查認為同步修復有助避免舊單字題錯配，schema 調整也保留原 token 預留與本機結構驗證；兩者不是 Codex 對話額度的解法。找到既有 `token-saving-tests.log` 的 197/197 結果，但其 types log 有兩處測試回呼型別錯誤，本輪已修正。舊 glossary checkpoint 回放與新真實新聞流程尚待獨立驗收，不能因合成測試成功而宣稱備援、準時出刊皆已穩定。

下一輪先唯讀取得最新 shortlist 與實際四選，留下重大新聞入選／落選的證據與卡點，再決定只修改來源、抓取、分群、評分或選擇中的哪一環。本輪未重新選題、未呼叫新聞生成模型，也未改寫 12/07 已刊內容。外部失敗通知、連續七天中午前出刊、NVIDIA/Gemini 真實續作與瀏覽器驗收仍未完成。

2026-12-07 商用穩定性：新增模型逾時的有限次續作，保留未知用量與成功稿件；Gemini3.6已通過實際三程度寫稿及複核，作中斷步驟備援。今日漏刊的不同原因、實測與仍待驗收項目見 [商用出刊檢核](COMMERCIAL_READINESS.md)。不能因單次修復成功宣稱每天準時已驗收。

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
