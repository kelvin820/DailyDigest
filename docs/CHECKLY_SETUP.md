# Checkly Hobby：一個 API Check 即可接上

使用既有 Checkly 帳號的 Hobby 免費方案。此接法由 Checkly 主動讀取公開監控網址，不必連結 Vercel 帳號、不需要網站管理密碼，也不需要把 API Key 提供給別人。

## Check 設定

在 Checkly 新增 API Check：

| 欄位 | 值 |
| --- | --- |
| 名稱 | Daily Digest 出刊監控 |
| Method | GET |
| URL | https://daily-digest-wine-two.vercel.app/api/publication-monitor |
| Assertion | HTTP status code equals 200 |
| Frequency | 每 10 分鐘 |
| Locations | 只選一個地區，例如 Singapore |

只建立這一個 API Check；不要開啟付費升級或自動 AI 診斷。正常固定執行量以 31 天計約 4,464 次，低於官方 Hobby 的每月 10,000 次 API runs；人工測試及重試也會占用額度。官方資料：https://www.checklyhq.com/pricing/ 。Hobby 方案為硬上限，維持原免費方案即可。

在 Alert channels 新增／選擇 Email，填入自己的接收信箱，將此 check 訂閱至該 channel，選取 Failure 與 Recovery。通知頻率保持狀態改變時通知；正常通過不寄信。可先用 channel 的測試功能確認信箱收得到，再儲存 check 並執行 Run check。

## 監控行為

`GET /api/publication-monitor` 是唯讀判定，不呼叫模型、不重選、不寫稿、不生圖、不重印或發布。

- 正常夜間等待與上午研究／生成：HTTP 200。
- 生成需要人工處理、或自動出刊被停用：HTTP 503。
- 發布前 50 分鐘（預設台北 11:10）仍未準備好：HTTP 503。
- 發布後五分鐘（預設 12:05）仍未發布：HTTP 503。
- 已發布且 12 篇、12 圖、36 題、6 份兩頁 PDF 完整：HTTP 200。
- 延遲發布後恢復 200，保留 `onTime=false`，不能冒稱準時；缺少任何數量仍是 503。
- 資料庫或網站不可用：503／連線失敗，由外部 Checkly 告警。

每十分鐘檢查代表從異常條件成立到被發現最多約十分鐘，再加上平台重試與信件投遞時間，不是精準在 11:10 或 12:05 發信。

## 驗證與交接

`tests/publication-monitor.test.ts` 驗證夜間不誤報、11:10 與 12:05 邊界、停用／卡稿、完整性與延遲恢復；加上 publication-status 共五項測試、型別及 lint 通過。

網站端的監控網址不等於 Checkly 已建立 check。只有在使用者帳號中儲存 check、訂閱 Email channel 並成功收信後，才可宣稱外部通知已接通。
