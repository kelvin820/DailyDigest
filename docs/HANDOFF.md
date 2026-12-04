# Daily Digest 接手入口

2026-12-05：使用者核准先比較新舊選題品質，再接入自動出刊；另要求正文目標縮至原先約八成。選題改善優先於打卡等留存功能，方案為出版社與題材均衡的候選 pool、正文讀取後產生 8–10 篇 shortlist、以可核對的故事亮點組四篇、保留亮點到分級稿、可單篇換題。這套新版選題尚未接入正式流程，不可宣稱已完成或已部署。

已新增可選 `readingProfile: 'compact-80-v1'`，供 `produceEditions` 的四篇 advisory 試稿使用：小學 32–48 詞、國中 48–72 詞、高中 72–96 詞，CEFR／句長與兩個生詞不變；省略次要資訊，不提高資訊密度或因單純詞數反覆重生。歷史 `editionSettings`、提示詞原檔及預設工作流程未變，既有付費 checkpoint 不受影響。**尚未修改新建 WebJob 的預設，也未部署。** 正式接入時須將新工作使用的 profile／targets 一起保存為快照，舊工作沒有此欄位則沿用舊設定，不能全域改預設後讓舊工作換 hash。

人工編修的歷史長短對照在 `content/reading-preview/compact-80-sample.json`；沿用 11/22 的一篇已刊故事，三版為 52→42、65→52、88→72 詞。`node --import tsx scripts/preview-compact-reading.mjs --verify` 使用本機 `output/pdf/recovered-2026-11-22/` 的原稿與圖片，產出 `output/reading-preview/compact-80/index.html` 和桌面／手機截圖；可用 `DD_CHROME` 指向系統 Chrome。工具無遠端讀取、模型呼叫或雲端寫入，非今日新聞，也非新版自動選題或供應商生成的實測證據。原快取不存在時會明確失敗，不偷偷取代資料或呼叫模型。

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
