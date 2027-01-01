import { join } from 'node:path'
import { existsSync, writeFileSync, renameSync } from 'node:fs'
import { archiveDir, readRegular, verifyArchive } from './archive.ts'
import { verifyMedia } from './media.ts'
import { inspect, parsePost } from './content.ts'
import { reviewed } from './review.ts'

type Item = { id: string; images: { url: string; alt: string; caption?: string }[]; plainHttp: string[] }
type Source = { url: string; file?: string; error?: string }
const escape = (s: string) => s.replace(/([\\\[\]|`*_~<>])/g, '\\$1').replace(/\s+/g, ' ')
const { edits } = verifyArchive()
const { urls, verified, missing, affected } = verifyMedia()
const items: Item[] = JSON.parse(readRegular(join(archiveDir, 'inventory.json'))).rows
const sources: Source[] = JSON.parse(readRegular(join(archiveDir, 'media', 'manifest.json')))
const cache = new Map(sources.map((s) => [s.url, s]))
const reviews = new Map(reviewed(archiveDir).map((r) => [r.id, r]))
const kinds = {
  screenshot: '截圖',
  diagram: '圖解',
  photo: '照片',
  illustration: '插圖',
  animation: '動圖',
  other: '其他',
}
const photos = Array.from(reviews.values()).flatMap((r) => r.images)
const priorities = join(archiveDir, 'review-priorities.md')
const proofReport = existsSync(join(archiveDir, 'FRONTEND-ASSETS.md'))
  ? ['另見[系列校稿的逐圖審查、來源和公開前建議](FRONTEND-ASSETS.md)。', '']
  : []
const audit = [
  '# 文章與素材審查',
  '',
  ...proofReport,
  '這份表只涵蓋本次審查的 ' +
    reviews.size +
    ' 篇草稿，含 ' +
    photos.length +
    ' 處配圖。' +
    photos.filter((p) => p.hold).length +
    ' 處暫不在預覽載入。原稿、原始素材、作者權利和上線核准分開管理。',
  '',
  '正文與程式範例保留原貌，校訂意見列在各篇下方。新摘要和替代文字已寫入私稿。文中的舊外連未逐一連線測試，歷史技術資訊仍需按目標版本重跑。',
  '',
  ...(existsSync(priorities) ? [readRegular(priorities).trim(), ''] : []),
  '## 暫不載入的圖片',
  '',
  ...Array.from(reviews.values())
    .filter((r) => r.images.some((p) => p.hold))
    .map(
      (r) =>
        '- [' +
        r.id +
        '](#review-' +
        r.id +
        ') 第 ' +
        r.images.flatMap((p, i) => (p.hold ? [i + 1] : [])).join('、') +
        ' 圖',
    ),
  '',
  '## 逐篇核對',
  '',
]
const lines = [
  '# 素材核對表',
  '',
  '本表對照匯入快照和目前私稿。' +
    (reviews.size ? '[逐篇內容、素材及風險審查](CONTENT-REVIEW.md)。' : '') +
    '重新執行 `npm run report` 會更新本檔。授權證據和人工註記請另存。',
  '',
  '共有 ' +
    urls +
    ' 個不同圖片網址。已核對 ' +
    verified +
    ' 個檔案的校驗值，尚缺 ' +
    missing +
    ' 個，影響 ' +
    affected.length +
    ' 篇。圖檔可用性、替代文字和對外使用權分別核對。',
  '',
  (missing ? '先處理未備份的文章，再處理圖片說明和來源。' : '圖片已備份，公開前請參照各篇的處理建議。') +
    '保留原始網址供追查，點選「本機」只會讀取已備份檔。',
  '',
]
if (affected.length)
  lines.push('## 缺圖的文章', '', ...affected.map((id) => '- [' + id + '](posts/' + id + '.md)'), '')
lines.push(...proofReport, '## 逐篇核對', '')
for (const item of items.toSorted(
  (a, b) => Number(affected.includes(b.id)) - Number(affected.includes(a.id)),
)) {
  const { meta, body } = parsePost(readRegular(join(archiveDir, 'posts', item.id + '.md')))
  const current = inspect(body).images
  const review = reviews.get(item.id)
  if (review)
    audit.push(
      '<a id="review-' + item.id + '"></a>',
      '',
      '### [' + escape(meta.title) + '](posts/' + item.id + '.md)',
      '',
      '**摘要**　' + escape(review.summary),
      '',
      '**內容核對**　' + escape(review.content),
      '',
      ...(edits.includes(item.id) ? ['**注意**　此稿在審查後又有變更。', ''] : []),
      ...(item.plainHttp.length ? ['另有 ' + item.plainHttp.length + ' 個 HTTP 連結待核對。', ''] : []),
      ...(item.images.length
        ? ['| 圖片 | 替代文字 | 素材核對與建議 |', '|---|---|---|']
        : ['本篇沒有內嵌圖片。']),
    )
  lines.push('### [' + escape(meta.title) + '](posts/' + item.id + '.md)', '')
  const checks: string[] = []
  if (edits.includes(item.id)) checks.push('草稿已有修訂，本表仍對應最初轉檔')
  if (meta.series?.key === 'frontend-30') checks.push('確認原始網路版重刊約定')
  if (item.plainHttp.length) checks.push('另查 ' + item.plainHttp.length + ' 個 HTTP 外連')
  if (checks.length) lines.push(checks.join('。') + '。', '')
  lines.push('| 順序 | 圖檔 | 目前替代文字 | 原替代文字 | 原圖說 |', '|---|---|---|---|---|')
  item.images.forEach((img, i) => {
    const source = cache.get(img.url)!
    const label = source.file ? '[本機](media/' + source.file + ')' : '**未備份**'
    const note = review?.images[i]
    if (note)
      audit.push(
        '| ' +
          (i + 1) +
          ' · ' +
          label +
          ' ' +
          kinds[note.kind] +
          ' | ' +
          escape(note.alt) +
          ' | ' +
          (note.hold ? '**暫不顯示**　' : '') +
          escape(note.review) +
          ' |',
      )
    lines.push(
      '| ' +
        [
          i + 1,
          label + ' · [原址](' + img.url + ')',
          current[i]?.url === img.url ? escape(current[i].alt) || '待補' : '順序已變更',
          escape(img.alt) || '無',
          escape(img.caption ?? ''),
        ].join(' | ') +
        ' |',
    )
  })
  lines.push('')
  if (review) audit.push('')
}
if (reviews.size) {
  const draft = join(archiveDir, '.reviews-' + process.pid)
  writeFileSync(draft, audit.join('\n') + '\n', { mode: 0o600, flag: 'wx' })
  renameSync(draft, join(archiveDir, 'CONTENT-REVIEW.md'))
}
const tmp = join(archiveDir, '.media-' + process.pid)
writeFileSync(tmp, lines.join('\n') + '\n', { mode: 0o600, flag: 'wx' })
renameSync(tmp, join(archiveDir, 'MEDIA.md'))
console.log({ verified, missing, affected: affected.length })
