import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  mkdtempSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { siteOrigin } from './address.ts'
import { assertUnique, digest, formatPost, inspect, parsePost, type Article } from './content.ts'
import { checkCatalog, externalRepairs, independent } from './catalog.ts'
import { ledger, replay } from './errata.ts'
import { reviewed, replayReviews } from './review.ts'
import { proofDraft, proofReviews, replayProofs } from './proof.ts'
import { convertAudio, convertMedium, type Conversion } from './convert.ts'
import { legacyLinks } from './legacy-links.ts'

export const root = realpathSync(join(import.meta.dirname, '..'))
export const archiveDir = join(dirname(root), 'blog-private')
export const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
export function readRegular(file: string) {
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > 4_000_000)
    throw new Error('Expected regular text file: ' + basename(file))
  return readFileSync(file, 'utf8')
}
export function assertDir(path: string) {
  if (!lstatSync(path).isDirectory() || realpathSync(path) !== resolve(path))
    throw new Error('Unsafe directory ' + basename(path))
}

function inventory(x: Conversion) {
  const post = formatPost(x)
  const { meta, body } = parsePost(post)
  checkCatalog(meta)
  const scan = inspect(body)
  if (scan.errors.length) throw new Error(meta.id + ' ' + scan.errors.join(','))
  if (!isDeepStrictEqual(scan.code, x.code)) throw new Error('Code fidelity failed: ' + meta.id)
  if (
    x.mediaInfo &&
    !isDeepStrictEqual(
      scan.images.map((i) => i.url),
      x.mediaInfo.map((i) => i.url),
    )
  )
    throw new Error('Image fidelity failed: ' + meta.id)
  const images = scan.images.map((img, i) => ({ ...x.mediaInfo?.[i], ...img, rights: 'pending' }))
  return {
    post,
    meta,
    row: {
      id: meta.id,
      slug: meta.slug,
      rawHash: x.rawHash,
      draftHash: digest(post),
      origin: meta.series?.key === 'web-audio' ? 'web-audio' : 'medium',
      canonical: siteOrigin + '/posts/' + meta.slug + '/',
      sources: meta.sources,
      changes: x.changes,
      adsRemoved: x.coverCount,
      codeBlocks: scan.code.length,
      codeHash: digest(json(scan.code)),
      linkCount: scan.links.length,
      plainHttp: scan.links.filter((u) => u.startsWith('http:')),
      images,
      missingAlt: images.filter((i) => !i.alt).length,
    },
  }
}
type Item = ReturnType<typeof inventory>
function checklist(items: Item[]) {
  const lines = [
    '# 歷史文章複核清單',
    '',
    '本機轉檔快照。內容和素材待審，尚未公開。核准前請勿將本目錄加入 Git 或外部服務。',
    '',
    '每篇先核對來源與實際正文，再處理程式碼、圖說、個資與授權。摘要是原文摘錄或來源簡介，發布前請校訂。圖片仍為來源連結，請先關閉編輯器的遠端圖片載入。',
    '',
    '詳見 [來源、素材和變更紀錄](./inventory.json)。上線前另核對〈前端三十〉出版約定。7 筆短文僅記錄來源檔名與校驗值，未轉入文章。',
    '',
    '| 首刊 | 本機草稿 | 來源 | 程式區塊 | 圖片 / 缺替代文字 | 特別核對 |',
    '|---|---|---|---:|---:|---|',
  ]
  for (const { meta: m, row: r } of items) {
    const links = m.sources
      .map((s) => '[' + (s.platform === 'ithome' ? 'iT' : 'Medium') + '](' + s.url + ')')
      .join(' · ')
    const title = m.title.replace(/([\\[\]|])/g, '\\$1')
    const notes = r.changes.filter((c) => /請核對|舊稿|補上|標題依|退格/.test(c))
    if (m.series?.key === 'frontend-30') notes.unshift('出版約定')
    if (r.plainHttp.length) notes.push('HTTP 外連')
    lines.push(
      '| ' +
        [
          m.publishedAt,
          '[' + title + '](posts/' + m.id + '.md)',
          links,
          r.codeBlocks,
          r.images.length + ' / ' + r.missingAlt,
          notes.join('、'),
        ].join(' | ') +
        ' |',
    )
  }
  return lines.join('\n') + '\n'
}
export function compileArchive(mediumExport: string, audioRepo: string) {
  const imports: Conversion[] = []
  const skipped: { file: string; hash: string }[] = []
  const posts = join(mediumExport, 'posts')
  const audio = join(audioRepo, 'iron-man-30-days')
  for (const file of readdirSync(posts)
    .sort()
    .filter((n) => /^\d{4}-\d\d-\d\d_.*\.html$/.test(n))) {
    const raw = readRegular(join(posts, file))
    const post = convertMedium(raw)
    if (post) imports.push(post)
    else skipped.push({ file, hash: digest(raw) })
  }
  for (const file of readdirSync(audio)
    .sort()
    .filter((n) => /^\d\d-.*\.md$/.test(n))) {
    imports.push(convertAudio(readRegular(join(audio, file)), file.slice(0, 2)))
  }
  const metas = imports.map((i) => i.meta)
  assertUnique(metas)
  const relink = legacyLinks(metas, externalRepairs)
  const items = imports.map((post) => inventory({ ...post, body: relink(post.body, post.meta) }))
  const rows = items.map((i) => i.row)
  const totals = {
    articles: items.length,
    medium: rows.filter((r) => r.origin === 'medium').length,
    excluded: skipped.length,
    webAudio: rows.filter((r) => r.origin === 'web-audio').length,
    promotions: rows.reduce((n, r) => n + r.adsRemoved, 0),
    codeBlocks: rows.reduce((n, r) => n + r.codeBlocks, 0),
    images: rows.flatMap((r) => r.images).length,
    missingAlt: rows.reduce((n, r) => n + r.missingAlt, 0),
    demos: metas.filter((m) => m.demos.length).length,
  }
  if (
    totals.medium !== 44 ||
    totals.excluded !== 7 ||
    totals.webAudio !== 31 ||
    totals.promotions !== 31 ||
    totals.codeBlocks !== 407 ||
    totals.images !== 219 ||
    totals.demos !== 22
  )
    throw new Error('Source batch changed. Reconcile before import: ' + JSON.stringify(totals))
  const legacy = Object.entries(independent).flatMap(([sourceId, [id, name]]) => {
    if (!name) return []
    const draft = readRegular(join(root, 'doc', name + '.md'))
    return [
      {
        id,
        sourceId,
        name,
        sha256: digest(draft),
        legacyTitle: draft.split('\n')[0].slice(2).trim(),
        oldLength: draft.length,
        importedLength: items.find((i) => i.meta.id === id)?.post.length,
      },
    ]
  })
  items.sort(
    (a, b) =>
      b.meta.publishedAt.localeCompare(a.meta.publishedAt) ||
      (b.meta.series?.order ?? 0) - (a.meta.series?.order ?? 0) ||
      a.meta.id.localeCompare(b.meta.id),
  )
  const files = new Map(items.map((i) => ['posts/' + i.meta.id + '.md', i.post]))
  files.set('.gitignore', '*\n')
  files.set('inventory.json', json({ version: 1, totals, skipped, legacy, rows }))
  files.set('README.md', checklist(items))
  return { files, totals }
}

// Publish the complete private batch in one rename. Replays are compare-only.
export function saveArchive(files: Map<string, string>, dir = archiveDir) {
  const parent = dirname(dir)
  assertDir(parent)
  if (resolve(dir) === root || resolve(dir).startsWith(root + '/'))
    throw new Error('Archive inside public repo')
  if (existsSync(dir)) {
    assertDir(dir)
    assertDir(join(dir, 'posts'))
    files = new Map(files)
    replay(files, dir)
    replayReviews(files, dir)
    replayProofs(files, dir)
    const changed = [...files]
      .filter(([path, value]) => {
        const file = join(dir, path)
        return !existsSync(file) || readRegular(file) !== value
      })
      .map(([path]) => path)
    if (changed.length) throw new Error('Preserved local files. Review differences: ' + changed.join(', '))
    return 'unchanged'
  }
  const tmp = mkdtempSync(join(parent, '.blog-import-'))
  writeFileSync(join(tmp, '.gitignore'), '*\n', { mode: 0o600, flag: 'wx' })
  mkdirSync(join(tmp, 'posts'), { mode: 0o700 })
  for (const [path, value] of files) {
    if (path === '.gitignore') continue
    writeFileSync(join(tmp, path), value, { mode: 0o600, flag: 'wx' })
  }
  renameSync(tmp, dir)
  return 'created'
}

export function verifyArchive(dir = archiveDir) {
  assertDir(dir)
  assertDir(join(dir, 'posts'))
  const index = JSON.parse(readRegular(join(dir, 'inventory.json')))
  const metas: Article[] = []
  const edits: string[] = []
  const corrections = new Map(ledger(dir).map((r) => [r.id, r]))
  const corrected: string[] = []
  const reviews = new Map(reviewed(dir).map((r) => [r.id, r]))
  const proofs = new Map(proofReviews(dir).map((r) => [r.id, r]))
  let matches = 0
  for (const row of index.rows) {
    if (!/^[a-z0-9-]+$/.test(row.id)) throw new Error('Invalid inventory ID')
    const draft = readRegular(join(dir, 'posts', row.id + '.md'))
    const proof = proofs.get(row.id)
    // Walk the edit chain backwards before checking the original import or correction.
    const raw = proof ? proofDraft(draft, proof, true) : draft
    if (proof) proofs.delete(row.id)
    const { meta, body } = parsePost(raw)
    const scan = inspect(body)
    if (meta.id !== row.id || scan.errors.length) throw new Error('Review required: ' + row.id)
    checkCatalog(meta)
    const correction = corrections.get(row.id)
    const review = reviews.get(row.id)
    if (review && review.before !== row.draftHash) throw new Error('Wrong review original: ' + row.id)
    if (review && review.after === digest(raw)) {
      if (
        review.summary !== meta.summary ||
        !isDeepStrictEqual(
          scan.images,
          review.images.map((img, i) => ({ url: row.images[i].url, alt: img.alt })),
        ) ||
        digest(json(scan.code)) !== row.codeHash ||
        !isDeepStrictEqual(meta.sources, row.sources)
      )
        throw new Error('Invalid review: ' + row.id)
      matches++
    } else if (correction && correction.before !== row.draftHash)
      throw new Error('Wrong original hash: ' + row.id)
    else if (correction && correction.after === digest(raw)) corrected.push(row.id)
    else if (digest(raw) !== row.draftHash) edits.push(row.id)
    else if (
      digest(json(scan.code)) !== row.codeHash ||
      !isDeepStrictEqual(meta.sources, row.sources) ||
      scan.images.length !== row.images.length
    )
      throw new Error('Inventory mismatch: ' + row.id)
    metas.push(meta)
  }
  assertUnique(metas)
  if (
    metas.length !== 75 ||
    metas.filter((m) => m.series?.key === 'frontend-30').length !== 31 ||
    metas.filter((m) => m.series?.key === 'web-audio').length !== 31
  )
    throw new Error('Missing archive entries')
  if (proofs.size) throw new Error('Unmatched proof reviews')
  if (corrected.length !== corrections.size)
    throw new Error('Some recorded corrections are missing or edited')
  return { verified: metas.length, corrected: corrected.length, reviewed: matches, edits }
}
