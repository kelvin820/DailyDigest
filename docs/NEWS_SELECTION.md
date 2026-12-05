# Daily Digest 選題與頭條雷達交接

更新：2026-12-05。工作分支 `codex/story-selection-integration`。這批修改來源池、正文選題、跨媒體事件關注度、編輯室候選與診斷；保留三種程度、十二張 AI 插畫、六份 PDF、09:00 選題／12:00 發布及已核准 PDF 模板。

## 四篇搭配

1. 今天只讀一則，先知道這件事：最近 48 小時的重要公共新訊。
2. 驚喜發現、動物或發明。
3. 人物、文化或生活故事。
4. 當天最佳的其他故事。

位置是推薦偏好，手選不受限制。同一事件不能占兩格；沒有合適故事時顯示替補原因，不捏造補位。選舉、重要企業領導更替、已證實的公眾人物平靜辭世可以中性解說，不能整類排除。購物指南、導購清單及推測性人事評論不算適合新聞。

## 來源與關注度

預設 16 個 RSS，NASA 另列選用。新增 Science News、Science News Explores、Mongabay、BBC 綜合頭條及商業、Guardian 商業、Focus Taiwan（中央社英文）。Focus Taiwan 使用官方 Feedburner RSS 的 origLink，只允許已登記新聞網域。Positive News 實測 403，沒有採用。

舊預設池在讀取時升級，並不寫回全域設定；自訂來源子集保留。在舊正式程式尚未切換前，勿從暫存版儲存新增來源，避免舊程式無法辨識。

RSS 僅用來發現故事。依出版社與分類輪替，保留綜合／商業／台灣頭條席位，最多 96 篇供初篩、最多 20 篇讀正文。相同媒體多個頻道不增加出版社配額，相同跨媒體標題則保留以供事件比對。

頭條雷達在初篩時提出同事件群，再以另一輪提示獨立核對是否真為同一具體事件；同公司、同主題、同出版社均不足以合併。單媒體群、超過六篇的可疑群、核對失敗群不影響事件去重。只在核對通過後由伺服器數實際媒體群：BBC 各頻道算一群，Science News 與 Science News Explores 合為 Society for Science。

目前初版關注度（0–100）：不同媒體覆蓋最高 40、公共重要性最高 30、RSS 頭條位置最高 20、新鮮度最高 10。這是編輯排序，不是事實可信度或全網熱度；頭條位置只是 RSS 排序代理，未爬取首頁。權重可按實際日刊回看調整，尚未實作每小時報導增速或全網通訊社轉載識別。

## 正文評選與失敗恢復

- 讀正文四路並行、45 秒整體時限；保留 robots、網域、大小與歷史日期檢查。頁面中的 aside、newsletter、廣告區塊不作正文；Focus Taiwan 的 .paragraph 內容可讀。
- 每五篇一組，兩組模型並行，評選每篇中文標題、摘要、亮點、收穫及適合位置。證據由模型選正文段落編號，伺服器還原原始 15–25 詞，避免抄引文、引號跳脫或字數出錯。
- 再每五篇一組、兩組並行，獨立核對全部具體說法、亮點引文與學生適讀性。不能以通過結構化 schema 代替事實核對。
- 最多一次、五篇修正，優先保留重要頭條；修正後再核對。修正失敗保留原已通過候選，不放行未核對的新稿。原核對組失敗時，新核對記錄須併入，不可只更新既有 ID。
- 通常 8–10 篇 shortlist；4–7 篇明確顯示不足；少於四篇停止。失敗的一組不抹除其他已完整核對的組；不把半份或缺欄回覆補預設值放行。
- 初篩格式錯誤可回退到原始來源的頭條／出版社均衡研究池，但這些來源仍須讀正文並核對，不能把 RSS 當已驗證故事。
- 每個模型步驟有獨立用量識別，未知用量不阻擋無關組；不偷偷重送未知請求。合法結果按 schema、提示、模型身份與輸入雜湊快取，換 round ID 不代表需要重付相同工作。
- NVIDIA native JSON Schema 已以真實 API 測過。只有選題使用 responseFormat=json_schema，保留原 writer/reviewer 設定；供應商最多一次格式修正，原始失敗回覆與用量保存。

正常完整評選約初篩 1＋正文 4＋核對 4 次；有跨媒體群加 1，必要修正加 2，各步可能有一次有界格式修正。不是舊版的「最多兩次」。真實時間與品質必須看紀錄，不能承諾固定秒數。

## 編輯室與儲存

候選可看原標題、正文亮點、收穫、原文證據、編輯分數、事件關注度與統計範圍。「換一篇」只換該位置，不寫稿、生圖或生成 PDF。正式刷新保留手選，compare-and-swap 防止覆蓋並行操作。

「試看新版選題（不改今天）」只建立獨立 round，不更動 news plan、job 或 release。預覽不能勾選正式發行。purpose 區分 verification、preview、publication，避免測試失敗被當成斷刊。

routine news API 不傳完整候選來源池、原始付費模型回覆和核對中間資料；需要時由已登入管理員明確讀取診斷。頭條未通過會顯示草稿問題，區分漏抓與改寫失敗。讀取狀態、診斷和審閱不呼叫模型或 PDF。

正文只在程序記憶體暫存十分鐘、最多 64 篇。資料庫保存來源中繼資料、正文雜湊、短引文及付費檢查點，無全文鏡像。

## 驗證與部署

使用者已明確授權持續真實 API 測試，不再限制兩次；不需要再次詢問 API 次數。此授權不等於切換正式網址或改寫既有刊物。

- `pnpm test`、`pnpm exec tsc --noEmit`。
- `DD_QA_DEV=1 node scripts/qa-news-workflow.mjs --api-only`：RSS／模型／Supabase 合成隔離；真實 Next、Workflow、Chromium PDF；候選 10、文章 12、圖 12、PDF 6、429 接續、儲存故障恢復、冪等自動發布和公開下載已通過。不是外部模型品質驗收，也不是瀏覽器視覺驗收。
- `scripts/probe-model-format.ts`：明確 flag、固定專案驗證；舊 configured 模型與 Ultra 的 native JSON Schema 均可工作，但舊模型有忽略 schema 的回覆。未輸出金鑰。
- `scripts/probe-news-sources.ts`：來源／正文探測，不用模型或正式刊物寫入。
- `scripts/check-live-selection.ts`：只由明確指定的 buildCommand 執行，綁定 2026-12-05 與 Marketplace Supabase；固定 UUID 防重付。驗證帳本為 usage:selection-verification:<UUID>，一般 preview 另有帳本，正式每日預算不提高。HTTP payload 不允許 verification 選項。
- `scripts/check-live-editor-api.ts`：在雲端建置內啟動 127.0.0.1 的真實 Next，以正常登入流程測既有管理密碼；不輸出或匯出金鑰、cookie，不新增認證繞過端點。驗證 401／403／422、重播已完成預覽不重跑模型、既有三程度 API 及六份 PDF 的頁數與雜湊；不重新生成 PDF。

### 已取得真實證據

round `90169c63-c95e-41d1-86fa-fd8c953588ce`：94 篇索引、初篩／正文 20、成功評選 15，7 次已結算模型請求，input 61,638／output 6,318 tokens，Ready 10 候選。第一篇為 BBC 的黃仁勳／NVIDIA 國會聽證後續，BBC 與 Guardian 兩媒體群。選題約 186 秒。來源與新模型確實能找到國際重要新聞。

但人工檢查發現該輪把同出版社不同故事誤合併、且放入導購，故不作最終品質驗收。現已增加跨媒體合併獨立核對、忽略單媒體錯誤大群、排除 thefilter/commentisfree URL 及導購核對規則，需以最新版本再驗證。

同輪真實 API 測試已過：正常登入、編輯室讀取約 1.7 秒、預覽重播約 1.1 秒；既有六份 PDF 各兩頁，SHA-256 完全吻合，未重製。這是建置環境內 HTTP 測試，不代表使用者桌面瀏覽器已視覺驗收。

前後 plan／release／job 合併 SHA-256 相同：`4fffd1905b34f4dedfc2a7f6b9c2203e730eebf077f9d4181368c4b459a7b8a4`。12/5 正常排程已發布，測試沒有重寫該刊。

### 發布邊界與後續

Production 環境有 EDITOR_ACTION_SECRET／LLM_API_KEY；一般 Preview 沒有，這是之前 Preview 無法登入的原因。使用 --prod --skip-domain 建立獨立驗收部署，不匯出正式設定。普通 pnpm build（Turbopack）能部署 Ready，不要因先前 webpack 的函式上限要求升級方案。

SELECTOR_MODEL 既有 Production secret 是舊模型；本次驗收部署以 build/runtime override 使用 `nvidia/nemotron-3-ultra-550b-a55b`，未改全域環境變數。若核准正式切換，也需對齊未來 Git 建置的 SELECTOR_MODEL。

正式網址仍不切換。自動審批先前拒絕 promote，原因為授權限定獨立驗收部署；沒有以 alias、推 main 或其他方式繞過。完成最新實測與分支備份後，再取得正式切換授權。其他並行 reader-learning／compact-reading 工作須保留；正式發布前整合最新 main，不能退回舊讀者功能。
