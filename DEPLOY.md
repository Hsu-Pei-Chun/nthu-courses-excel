# Cloudflare Worker 部署指南

要做的事：在 Cloudflare 上跑一個小小的 proxy，讓網頁可以無 CORS 限制地拿到清大課程資料。Worker 每小時第 7 分向清大抓一次，存進 KV；使用者一律拿存好的那份，不必等清大。清大抓不到時沿用上一份。**免費方案就夠用**。

更新既有的 Worker 時，下面兩種做法選一種。

## 做法 A：用指令部署

在這個 repo 的資料夾執行（需要 Node.js；第一次會開瀏覽器登入 Cloudflare）：

```
npx wrangler@4 deploy
```

第一次會自動建立 KV 並把 `id` 寫回 `wrangler.jsonc`，請把這個變更 commit。

## 做法 B：在 Cloudflare 網頁上操作

請照順序做，**先綁好 KV 再換程式**，否則程式會找不到存放的地方而出錯。

### 1. 開啟 Worker

登入 https://dash.cloudflare.com ，點 **Workers & Pages** → `nthu-courses-proxy`（還沒有的話，用 **Create application** → **Create Worker** 建立同名的 Worker）。

### 2. 建立並綁定 KV

1. 到 **Storage & databases → KV** 建立一個 namespace，名稱例如 `nthu-courses`
2. 回到 Worker 的 **Bindings** → **Add** → **KV namespace**，Variable name 填 `COURSES`，選剛建立的 namespace

### 3. 貼上程式並設定排程

1. 點 **Edit code**，全部刪掉，貼上 `worker.js` 的內容，按 **Deploy**
2. 到 **Settings → Trigger events**，新增 Cron Trigger：`7 * * * *`

## 拿到你的 Worker URL

部署完成後 Cloudflare 會顯示你的 Worker URL，格式長這樣：

```
https://nthu-courses-proxy.<你的子網域>.workers.dev
```

例如：`https://nthu-courses-proxy.philosophysis.workers.dev`

## 驗證能拿到資料

在瀏覽器網址列直接貼上 Worker URL 按 Enter，應該會看到整頁密密麻麻的 JSON 文字（unicode escape 編碼的中文）。如果看到，代表 proxy 已經 work。

## 限制

- **每天 100,000 個 requests**：以你的用量遠遠用不完
- **KV 單一檔案上限 25 MB、每天寫入 1,000 次**：清大檔案 3.2 MB，每天最多寫 24 次，OK
- **CPU 時間 10ms**：所以只檢查檔案頭尾是否完整，不解析整份 JSON

## 出狀況時

| 症狀 | 可能原因 |
|---|---|
| Worker URL 回應 502「無法取得課程資料」 | KV 還沒有資料，而且清大 server 暫時抓不到，等一下重試 |
| 資料一直沒更新 | 到 Worker 的 Logs 看排程的錯誤訊息；回應的 `Last-Modified` 是清大產生該檔的時間 |
| 錯誤 1101，紀錄提到 `getWithMetadata` | 沒有綁定名為 `COURSES` 的 KV |
| 顯示 Cloudflare error 1101/1102 | Worker code 有 syntax error，重新貼一次 worker.js |
| HTML 抓 Worker 還是 CORS error | Worker code 漏了 `Access-Control-Allow-Origin` header，檢查 worker.js 是否完整 |

## 下一步

部署完成、確認 Worker URL 能拿到資料後，把 URL 告訴 Claude，他會幫你改 HTML 變成「一鍵下載」版本。
