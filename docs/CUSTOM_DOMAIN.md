# 正式網域接續設定（2026-12-08）

已完成上線：正式網址 https://dailydigest.win ，誤拼 `dialydigest.win` 與 `www.dailydigest.win` 以 308 導向正確根網域。真實瀏覽器已驗證兩個轉址均保留 path/query，新網域 Google 登入回到 `/account` 成功，顯示原本的最近瀏覽、已同步到帳號與 owner 入口；編輯室確認站主後仍要求原有管理密碼，未代填密碼。

來源 `e55a7fbc4e103fff84be66529ee41909b6ab40a4` 已上 GitHub main。先驗證並 promote staged Production `dpl_5tDHsw2KPPiMoUH4Mfp2eRHkBFJX`；最終相同 Git-main 來源 READY 部署為 `dpl_EQLaMUVjAJAwXimDPENQJD2bdbRx`（`daily-digest-29e2hv8by-ckm13.vercel.app`，至 READY 約 43 秒）。227 項單元、正式建置、七項新站匿名 HTTP／保護檢查通過；最終 15 分鐘 error 查詢零筆。12/07 小學彩色 PDF 在新舊網址及切換後 SHA-256 均一致，未重新生成內容。

原 `daily-digest-wine-two.vercel.app` 仍保留可用，未強制轉址，避免影響既有監測或排程入口。接下來的手機／電腦驗收請統一使用新正式網址；雙裝置與離線／複習驗收尚未因此自動通過。

使用者已在 Cloudflare 註冊一年 `dailydigest.win`，並另持有誤拼的 `dialydigest.win`。預定以前者作正式網址，後者轉址；沒有代購、續約或修改自動續約。

## 已完成

- 已透過現有 Vercel CLI 將網域加入 `ckm13/daily-digest`（`prj_AoSHUcgOzOtlJ1M1Nv47DfKKZ9XY`）。正確根網域直接提供網站；誤拼根網域與 `www.dailydigest.win` 均已設定並讀回核對 308 導向 `dailydigest.win`，沒有轉址鏈。
- 使用者登入 Cloudflare 後，已核對兩個 zone 原本為空；正確根網域依 Vercel 當次指定設定 A `216.150.1.1` 與 `216.150.16.1`，www 與誤拼根網域 CNAME 指向 `9db4ed777b55a3bc.vercel-dns-017.com`。全部 DNS-only／Auto TTL，沿用 Cloudflare nameservers，沒有新增 MX 或郵件服務。
- 三個 hostname 的 Vercel DNS verify 均為 ok。正確根網域公開 HTTP 200；錯字及 www 的公共 DNS 回覆正確，完整 TLS 憑證驗證及 308 path/query 轉址通過，真實瀏覽器也各自到達正確網址。早期本機負面 DNS 快取未拿來判定全網失敗，亦未停用 TLS 檢查。
- 已在 Supabase 儲存 Site URL `https://dailydigest.win`，另加新站 `/auth/callback` 與 `/auth/callback?next=**`，舊站 allowlist 保留過渡。Google 原 client 加上新正確網域的 JavaScript origin，舊 origin 保留，Google→Supabase callback 不變；未讀取或更換 Secret，測試模式及私人限制保留。
- Production `APP_URL` 已更新為新網址並部署，已合併遠端 `f593b13` 的出刊監測修正。登入與部署結果以上方最後紀錄為準。
- 自動審核曾拒絕在尚未建立轉址前儲存錯字 DNS。已先在 Vercel 建立並讀回核對 308，再明確使用 DNS-only 儲存記錄；沒有繞過拒絕或啟用 Cloudflare 代理。

## 本次執行順序（已完成；維護時參考）

1. 登入 Cloudflare，核對兩個 zone 的註冊／啟用及 DNS 現況。沿用 Cloudflare nameservers，保留既有 MX、TXT 等其他記錄。
2. 取得 Vercel 對實際 zone 的最新指定記錄，套用 DNS-only 指向；核對兩網域 DNS 與 HTTPS 正常。
3. 將誤拼網域設定轉向 `https://dailydigest.win`，確認路徑／query 保留與不產生迴圈。
4. 在 Supabase 加上新站 callback allowlist、Site URL，保留需要的舊站 callback 以利過渡；Google → Supabase 的 callback host 不變。Google Web client 的網站 origin／品牌網站資訊如需更新，只加入實際持有的正確網域；不重新建立或輸出 client secret，不改公開註冊／付款開關。
5. DNS／HTTPS 與登入 provider 前置設定就緒後才將 Production `APP_URL` 切到新站並部署。先核對遠端 main 與目前 live 來源，避免覆蓋其他聊天的出刊更新。
6. 驗收首頁／文章／PDF、新站 Google 實際登入、既有會員沿用、owner 管理入口及錯字轉址。舊網域 cookie 不會自動移到新網域，需在新站重新登入；不據此宣稱資料遺失。

私人帳號限制、公開註冊／收款延後及雙裝置驗收待辦不變。記錄實際部署、驗收與仍待項目後再宣稱新網域上線。
