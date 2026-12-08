# Google 登入施工與設定

2026-12-08 新正式網域 https://dailydigest.win 已部署並完成真實 Google 登入；原帳號最近瀏覽可讀回，顯示「已同步到帳號」及站主管理入口。Supabase Site URL／兩條新站 callback 與 Google Web origin 已更新，原 Supabase provider callback 和 Client Secret 不變；舊網址設定保留過渡。證據見 [正式網域](CUSTOM_DOMAIN.md)，以下較早網址記錄為歷史。

## 2026-12-08 外部設定驗證

首次登入已驗收：使用者完成 Google 授權並回報成功，能看到自己帳號下的管理入口。瀏覽器讀回正式帳號頁，確認同一帳號、免費資格、owner 管理連結及「已同步到帳號」；Supabase UID 與登入前一致，沿用原會員。未代替使用者修改閱讀資料或輸入管理密碼。雙裝置同步、重開保留／單機登出、離線恢復及管理密碼解鎖仍待實際驗收；下方「停在首次授權」是先前檢查的歷史階段。

使用者已明確同意 Google 資料政策，品牌建立成功。Google Cloud 的 Daily Digest 專案已有 `Daily Digest Web` 網頁用戶端，目標對象維持外部／測試，測試名單僅站主一人。使用者親自建立憑證並填入 Supabase；儀表板已確認 Google provider ENABLED，email confirmation 仍開啟，anonymous sign-in 與 manual linking 仍關閉。沒有讀取或複製 Client Secret。

合併當時最新正式來源 `dde1726`，保留自動出刊更新；整合來源 `4994f02` 的 224 項單元測試通過。正式環境已設定 `GOOGLE_LOGIN_ENABLED=true`，建立待驗證的 staged Production。真正 Google 回呼、原帳號 UUID 沿用及雙裝置驗收仍待完成；下方未設定／未啟用敘述是 12/07 歷史。

已完成 Production 部署：先驗證並 promote `dpl_HzAfEoZFE3Y4sDahmZXBxQLVSQ5w`，再核對 Git-main 相同來源 `4994f023a40e24972684e4055eaa66c42a1a4f55` 的最終 READY 部署 `dpl_Bbb862wtdSkdqmNExjkSYHromwfW`（`daily-digest-m1fq8hmjd-ckm13.vercel.app`，建置至 READY 約 42 秒），公開網址仍為 https://daily-digest-wine-two.vercel.app 。六項公開 HTTP 檢查通過：login/account/about 200、reader sync 與 editor session 401、editor 307；公開頁沒有管理入口或站主 email。最終部署 15 分鐘 error 查詢回傳零筆，未新增監控整合。

真實瀏覽器已從正式 `/login` 按 Google 登入，成功到達正確 OAuth client 的 Google 帳號選擇及首次授權畫面；請求只有名稱／頭像／email，沒有郵件、雲端檔案或離線存取。停在由使用者確認「繼續」的步驟，尚未把這一步記為登入成功。待使用者完成後核對既有會員 UUID 沿用、owner 管理入口及兩台裝置同步。此次驗證未寄出真實郵件，也未寫入閱讀紀錄。

2026-12-07，使用者已要求加入 Google 登入，並同意以既有私人 email 作為 Google 授權畫面的支援信箱，暫供指定帳號測試。公開註冊及付款仍延後。不要把私人 email 或任何 Client Secret 寫入文件、程式碼或聊天。

## 程式

- `/login` 以「使用 Google 登入」為主要按鈕，email 免密碼登入為可展開的備援；未啟用時維持 email 登入。伺服器開關 `GOOGLE_LOGIN_ENABLED` 預設 false，須在 Supabase Google provider 設定完成後才對正式站啟用。
- Server Action 使用既有 Supabase SSR client 與 PKCE；請求範圍只有 `openid email profile`，不要求 Gmail、Drive、付款或離線 Google API 權限。使用帳號選擇器，不將私人測試 email 放入公開的 login_hint。
- 檢查請求來源與 canonical APP_URL，next 僅允許站內路徑；授權 URL 僅可指向目前 Supabase 的 `/auth/v1/authorize?provider=google`。
- 回到既有 `/auth/callback?next=...&method=google` 交換 code，再驗證 Supabase 回傳的已確認 email 與既有私人測試白名單；不符合即登出，不給同步或管理權限。取消授權、code／verifier 失敗使用一般可理解訊息，不顯示 provider 原始錯誤字串。
- Google 與 email 都沿用 Supabase Auth UUID 及原有 reader_records／權限，不另建第二套會員文件。Supabase 可自動連結相同 email 的身分，但真正的既有帳號 UUID 是否沿用，仍要在實際登入時核對，不能由合成測試推論。
- 每次開始 Google 登入先移除舊的編輯室解鎖 cookie；站主仍須通過原有 verified owner 檢查並重新輸入管理密碼。

## 外部設定

已在瀏覽器確認：Supabase 專案為 `oaeihtxvtljnpzuxqtvc`，Google provider DISABLED、Client IDs／Secret 未填。沿用 Google Cloud 專案 **Daily Digest**（`gen-lang-client-0576979848`），不另建計費資源或更動既有模型金鑰。

Google 品牌資料已準備：**Daily Digest by DayDay**、使用者同意的支援／聯絡信箱、外部使用者類型的 **Testing** 模式。頁面停在 Google API 使用者資料政策的未勾選核對步驟；條款同意尚待使用者確認，不可代為假設接受。

設定完成順序：

1. 完成 Google 品牌，維持測試模式；測試使用者僅加入站主本人。
2. 建立 **Web application** OAuth client，名稱可用 **Daily Digest Web**。
3. Authorized JavaScript origin：`https://daily-digest-wine-two.vercel.app`。
4. Authorized redirect URI（Google → Supabase）：`https://oaeihtxvtljnpzuxqtvc.supabase.co/auth/v1/callback`。
5. 將 Client ID／Secret 直接填入 Supabase Google provider。開啟 Google，保留 nonce 檢查及「必須有 email」限制。不將 Client Secret 放入 Vercel 或 Next 前端。
6. 確認 Supabase → 本站的 Site URL 為 `https://daily-digest-wine-two.vercel.app`，允許 `/auth/callback` 與 `/auth/callback?next=**`；新流程維持 next 為第一個查詢參數。
7. 在 Vercel Production 設定 `GOOGLE_LOGIN_ENABLED=true`，發布已驗證的程式。
8. 以站主本人 Google 帳號真實登入，確認 Supabase 原有 UUID、同步紀錄及 owner-only 管理入口，再由第二台裝置測試同步。不能把合成 Google provider 當成 Google 真實驗收。

## 已完成的本機驗證

211 項單元測試、正式 build／型別、修改範圍 lint 通過。`node scripts/qa-reader-accounts.mjs --google-only` 使用真實 Next／Chrome 與本機合成 Auth，驗證最小 scopes、PKCE challenge/verifier、HTTP-only cookie、同帳號紀錄保留、兩個 Google session 的讀完／收藏同步、非受邀帳號拒絕、舊編輯 cookie 清除、缺少 verifier、取消授權、外部 next 拒絕，以及 390／1280 版面。零真實郵件、零正式資料寫入；`realGoogleOAuth=false`。

Email 內部登入、站主管理與一般帳號同步的隔離回歸也通過。

截圖與報告：`output/accounts-qa/google-login-390.png`、`google-login-1280.png`、`google-report.json`。來源已推至 `codex/reader-accounts`；未推 main、未切換正式網址。自動審核拒絕了在 Google provider／Client／政策尚未完成前建立啟用版的部署；沒有繞過重試或改開正式功能。正式站仍使用既有站主管理版本，`GOOGLE_LOGIN_ENABLED` 保持未啟用。正式部署／真實 provider 驗收仍待外部設定完成。

官方參考：
- https://supabase.com/docs/guides/auth/social-sign-in/auth-google
- https://supabase.com/docs/guides/auth/auth-identity-linking
