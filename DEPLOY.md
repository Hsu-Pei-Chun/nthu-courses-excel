# Cloudflare Worker 部署指南

要做的事：在 Cloudflare 上跑一個小小的 proxy，讓網頁可以無 CORS 限制地拿到清大課程資料。**免費方案就夠用**。

資料流：

1. GitHub Actions「更新課程資料」每小時第 17 分向清大抓檔，放到這個 repo 的 `course-data` 分支
2. Worker 每小時第 37 分從 GitHub 拿來存進 KV
3. 使用者一律拿 KV 裡的那份；前面任何一步失敗，都沿用上一份

不讓 Cloudflare 直接向清大抓，是因為這段連線常慢到抓不完。

## 部署（需要 Node.js，並已用 `npx wrangler@4 login` 登入）

**先在預覽網址確認，再切換正式版**，不要直接 `wrangler deploy`：2026-12-28 直接部署時抓不到資料，正式網址中斷了約 4 分鐘。

1. 確認 `course-data` 分支有 `open_course_data.json`（沒有的話，到 Actions → 更新課程資料 → Run workflow）
2. `npx wrangler@4 versions upload`，打開它顯示的 Version Preview URL，確認看得到課程資料。第一次開啟會順便把資料存進 KV
3. `npx wrangler@4 versions deploy <version id>@100%`，切換成正式版
4. `npx wrangler@4 triggers deploy`，更新排程

要回復時：`npx wrangler@4 rollback <前一個 version id>`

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
| Worker URL 回應 502「無法取得課程資料」 | KV 還沒有資料，而且暫時連不上 GitHub，等一下重試 |
| 資料一直沒更新 | 先看 GitHub Actions「更新課程資料」有沒有失敗或被停用（repo 太久沒有動靜時，GitHub 會停用排程），再看 Worker 的 Logs |
| 錯誤 1101，紀錄提到 `getWithMetadata` | 沒有綁定名為 `COURSES` 的 KV |
| 顯示 Cloudflare error 1101/1102 | Worker code 有 syntax error，重新貼一次 worker.js |
| HTML 抓 Worker 還是 CORS error | Worker code 漏了 `Access-Control-Allow-Origin` header，檢查 worker.js 是否完整 |

## 下一步

部署完成、確認 Worker URL 能拿到資料後，把 URL 告訴 Claude，他會幫你改 HTML 變成「一鍵下載」版本。
