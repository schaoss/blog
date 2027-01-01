# GC GroupChat

以 Astro 產生靜態部落格。正式網址集中在 `src/address.ts`，網站名稱與發行清單由 `content/release.json` 指定。首頁提供 WebSite 結構化資料，文章使用 BlogPosting。

留言系統 · Powered by [Waline](https://waline.js.org/)

## 本機建置

使用 Node.js 24.13 以上版本，在專案根目錄執行下列指令。

```sh
npm ci --ignore-scripts
npm run check
npm run check:site
npm run verify
npm run build
```

建置結果在 `dist/`。沒有核准文章時，站內搜尋、RSS 和文章清單都會是空的。建置不會部署網站。`doc/` 是早期文件，不會被建置成網頁。

## 文章留言

正式文章展開留言後才會讀取 Waline，送出前才載入 Turnstile。以文章的正式路徑（含尾斜線）區隔討論，修改 slug 前需先處理既有留言的對應。讀者免登入、暱稱選填，留言與回覆均須站長核准才公開。管理後台與資料庫由獨立服務維護。

將 `src/address.ts` 的 `commentsEnabled` 設為 `false` 後重新建置發布，即可關閉前端入口並保留留言。版本回復時仍須維持後端預審。建置完成後執行 `node tests/comments.mjs`，以本機瀏覽器和攔截的模擬回應驗證互動，不會送出真實留言。

## 自動驗證

[GitHub Actions](.github/workflows/ci.yml) 在 PR 及推送至 `master` 時執行型別檢查、單元測試、模擬發布與撤稿、Git 版文章及圖片檢查，最後建置靜態網站。驗證工作只有讀取權限，PR 不會部署或上傳網站及預覽產物。私人審稿與校稿測試留在本機。

若要核對正式輸出，在完成上述安裝與測試後依序執行以下指令。最後一步會比對搜尋、文章與媒體清單、RSS、網站地圖、爬蟲及回應標頭設定。

```sh
npm run check:library
npm run build:data
npm run build
node tests/output.mjs
```

## 自動部署

只有 `master` 推送通過驗證後，獨立的 GitHub Actions 工作才有權將 `workers-release` 快轉到同一筆提交。不要手動更新這個分支。Cloudflare 部署憑證留在 Workers Builds。GitHub 不保存建置產物或發布密鑰。

[Workers Builds 設定](cloudflare-build.json) 只監看 `workers-release`。Cloudflare 依鎖檔重建、核對輸出，並在發布前確認兩個遠端分支仍與本次提交一致。只把 `dist/` 發布到 [blog Worker](cloudflare.config.ts)。初次上線前若清單仍空白且準備頁在線，只模擬打包。正式上線後撤下最後一篇文章也會重新發布。

用 `node --test tests/deployment.mjs` 離線測試發布條件。GitHub 的推送工作代表交接完成，實際部署結果請查 Cloudflare 的 blog 建置紀錄並比對提交。失敗時先檢查最新一次建置，修正後由 `master` 重新驗證。必要時可回復同一 Worker 的上一個安全版本。

## 在本機閱讀 Git 版文章

`content/library/posts/` 裡的 Markdown 和 `content/library/media/` 裡的配圖在 GitHub 上公開可讀。安裝依賴後，執行 `npm run preview:library`，開啟 [本機預覽](http://127.0.0.1:4330/)。只要檢查文章和產生預覽頁面，執行 `npm run check:library` 即可。兩者都不需要私人匯出檔或審查紀錄。

文章保留原始發表日期和出處。部分截圖改以文字或示例呈現，部分外部素材保留連結。圖片使用 `../media/<sha256>.<ext>` 相對路徑，檔名取自圖片內容。請填寫替代文字，並保留原有的圖說、作者及授權連結。檢查會拒絕缺圖、內容與檔名不符的圖片，以及沒有文章引用的檔案。

Git 版預覽包含草稿和已核准的文章，輸出在 `.cache/library/`。請勿把未公開的文章或素材放進這個目錄。

## 發行與撤稿

正式建置只讀取 `content/release.json` 的 `approved` 清單。Git 版文章的每筆核准資料包含 `id`、`"source": "library"` 和原始 Markdown 檔案的 `sha256`。建置時會驗證以下條件。

1. 稿件已核對內容、出處與圖片，設為 `status: published`、`rights: cleared` 和 `media: cleared`。
2. 稿件與清單的雜湊相符，配圖內容與檔名相符。更新文章或圖片後，請重新審查並更新核准資料。
3. 系列資料與對照表相符。乾淨的 checkout 使用 `data/web-audio.json`，不需要私人匯入資料。校稿中的《前端三十》不會經由 Git 版文章發行。

將單篇從清單移除後重建，即可從網站、搜尋、RSS 和網站地圖撤稿。其他核准文章未引用的配圖也會從輸出移除。GitHub 的原稿與提交紀錄仍然公開。交付部署時只使用 `dist/`。

## 圖片與圖說

文章裡的配圖要使用 Markdown 圖片語法。若點圖需前往影片或其他網站，可把圖片放進連結裡，例如 `[![示範畫面](../media/圖片檔名)](https://example.org/)`。替代文字只用於描述畫面，原圖與可見圖說要分別保留。

Git 版預覽和正式建置會從每個 GIF 產生靜態 WebP 預覽，讀者按下播放才載入動畫。停止後會恢復預覽。正式輸出檢查會逐篇比對圖片順序、替代文字、圖說數量和動圖預覽檔。

替代文字描述畫面。圖片獨立成段，下一段以半形冒號和空格起頭，就會顯示為圖說。可以保留署名連結、強調和行內程式碼。未加標記的段落仍為正文。

```markdown
![兩條折線在第三個月交會](圖片網址)

: 三月開始採用新流程。資料來自[研究紀錄](https://example.org/notes/)。
```

正式建置會把 Git 版文章的圖片連結轉成 `/media/<sha256>.<ext>`，保留程式碼範例中的相對路徑。未指定 `source` 的舊格式發行項目仍從 `content/posts/` 和 `content/media/` 讀取，圖片路徑須使用 `/media/<sha256>.<ext>`。

## 本機資料

網站使用的字標、頭像、主題插圖和深淺色 favicon 隨程式碼提供。未提供品牌圖檔時，介面以文字站名呈現。匯入對照表、審稿紀錄與未公開的原始檔另存。歷史資料工具需要本機的 `data/ithome.json`、`data/import.local.json` 和相鄰的私人資料夾。一般網站開發及整合測試不需要這些檔案。

重建歷史稿時，可用本機的 `data/external-links.local.json` 重套人工核對過的外連修訂。每個鍵是完整的原始網址，值為 HTTPS 新址、站內文章路徑或 `null`（移除連結並保留文字或圖片）。只比對正文 Markdown 連結，不改動程式碼與原始出處。公開網站直接使用審核後的 Markdown。

`npm run preview:private` 在 127.0.0.1 的 4328 埠提供審稿預覽。`npm run preview:proof` 在 4329 埠提供獨立的系列校稿預覽。缺少本機素材審查紀錄時只顯示文字。有紀錄時，校稿頁會核對文章版本、圖序、替代文字和檔案校驗值，僅載入相符的本機圖片。這份紀錄不會變更正式發行清單。

兩個預覽都不產生正式的 RSS 或網站地圖，請勿對外開放。分別以 `npm run check:ui` 和 `npm run check:proof` 驗證。

## 早期專案說明

工作一段時間了，近期一直深刻體會到知識分享的重要性，想說該把自己所知所學記錄下來。參考了許多前輩的作法，最後決定要在這邊跟 [Medium](https://medium.com/@schaos) 同步連載。

文章的主要範圍應該會是 前端、Javascript 相關，偶爾補一些職場心得；沒有意外的話，希望能保持一至兩週一篇吧...

文章有任何問題或錯誤，都歡迎你不吝指出；如果有想要聊聊的主題，也很歡迎開個 issue 讓我知道～
