# GC GroupChat

以 Astro 產生靜態部落格。正式網址集中在 `src/address.ts`，網站名稱與發行清單由 `content/release.json` 指定。首頁提供 WebSite 結構化資料，文章使用 BlogPosting。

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

## 圖片與圖說

替代文字描述畫面。圖片獨立成段，下一段以半形冒號和空格起頭，就會顯示為圖說。可以保留署名連結、強調和行內程式碼。未加標記的段落仍為正文。

```markdown
![兩條折線在第三個月交會](圖片網址)

: 三月開始採用新流程。資料來自[研究紀錄](https://example.org/notes/)。
```

正式文章須使用經驗證的 `/media/<sha256>.<ext>` 路徑。每次修改 Markdown 都要重新核對內容與素材狀態，並以新檔案的 SHA-256 核准。只有符合發行清單的檔案能進入正式輸出。

## 本機資料

文章、圖片、品牌圖檔、匯入對照表與審稿紀錄另存。未提供圖檔時，介面以文字站名呈現。歷史資料工具需要本機的 `data/ithome.json`、`data/import.local.json` 和相鄰的私人資料夾。一般網站開發及整合測試不需要這些檔案。

`npm run preview:private` 在 127.0.0.1 的 4328 埠提供審稿預覽。`npm run preview:proof` 在 4329 埠提供獨立的文字校稿預覽。兩者都不產生正式的 RSS 或網站地圖，請勿對外開放。分別以 `npm run check:ui` 和 `npm run check:proof` 驗證。

## 早期專案說明

工作一段時間了，近期一直深刻體會到知識分享的重要性，想說該把自己所知所學記錄下來。參考了許多前輩的作法，最後決定要在這邊跟 [Medium](https://medium.com/@schaos) 同步連載。

文章的主要範圍應該會是 前端、Javascript 相關，偶爾補一些職場心得；沒有意外的話，希望能保持一至兩週一篇吧...

文章有任何問題或錯誤，都歡迎你不吝指出；如果有想要聊聊的主題，也很歡迎開個 issue 讓我知道～
