import { createServer } from 'node:http'
import { join } from 'node:path'
import { readFileSync, readdirSync } from 'node:fs'
import { archiveDir, assertDir, readRegular, verifyArchive } from '../archive.ts'
import { digest, inspect, parsePost } from '../content.ts'
import { readReleaseConfig } from '../release.ts'
import { reviewed } from '../review.ts'
import { ledger } from '../errata.ts'
import { proofReviews } from '../proof.ts'
import { verifyMedia } from '../media.ts'
import { generate, headers, measure } from './build.ts'
import { localFile, type Media } from './markdown.ts'

function proofRecords() {
  const reviews = proofReviews(archiveDir)
  if (reviews.length) return reviews
  const index: { rows: { id: string; draftHash: string }[] } = JSON.parse(
    readRegular(join(archiveDir, 'inventory.json')),
  )
  const corrections = new Map(ledger(archiveDir).map((row) => [row.id, row.after]))
  const rows = index.rows.filter((row) => /^frontend-30-(?:\d\d|summary)$/.test(row.id))
  if (rows.length !== 31) throw new Error('Incomplete proof series')
  return rows.map(({ id, draftHash }) => ({ id, after: corrections.get(id) ?? draftHash, images: null }))
}

export async function preview(proof = false) {
  const checks = verifyArchive()
  if (checks.reviewed !== 44 || checks.edits.length || verifyMedia().missing)
    throw new Error('Complete reviews and media verification first')
  const assets = join(archiveDir, 'media')
  const manifest: { url: string; file: string; sha256: string }[] = JSON.parse(
    readRegular(join(assets, 'manifest.json')),
  )
  const records = new Map(manifest.map((r) => [r.url, r]))
  const media: Media = new Map()
  const hidden = new Set<string>()
  const posts = (proof ? proofRecords() : reviewed(archiveDir))
    .map((record) => {
      const raw = readRegular(join(archiveDir, 'posts', record.id + '.md'))
      const post = parsePost(raw)
      if (
        digest(raw) !== record.after ||
        post.meta.status !== 'draft' ||
        (post.meta.series?.key === 'frontend-30') !== proof ||
        post.meta.id !== record.id
      )
        throw new Error('Unknown preview article')
      inspect(post.body).images.forEach((img, i) => {
        const file = records.get(img.url)
        if (!file || !localFile.test('/media/' + file.file)) throw new Error('Missing local image')
        const review = record.images?.[i]
        if (!review || ('hold' in review && review.hold)) hidden.add(file.sha256)
        if (proof && review && (!('sha256' in review) || review.sha256 !== file.sha256 ||
            review.url !== img.url || review.alt !== img.alt))
          throw new Error('Image review mismatch: ' + record.id)
        media.set(img.url, null)
      })
      return post
    })
    .sort(
      (a, b) =>
        b.meta.publishedAt.localeCompare(a.meta.publishedAt) ||
        (b.meta.series?.order ?? 0) - (a.meta.series?.order ?? 0),
    )
  const files = new Map<string, Buffer>()
  for (const url of media.keys()) {
    const record = records.get(url)!
    if (!hidden.has(record.sha256)) {
      const path = '/media/' + record.file
      const bytes = readFileSync(join(assets, record.file))
      if (digest(bytes) !== record.sha256) throw new Error('Media changed')
      files.set(path, bytes)
      media.set(url, await measure(path, bytes))
    }
  }
  const dir = await generate({
    siteName: readReleaseConfig().siteName,
    posts,
    pages: [],
    media: [...media],
    preview: true,
    proof,
  })
  return previewFiles(dir, files)
}

export function previewFiles(dir: string, files: Map<string, Buffer>) {
  assertDir(dir)
  for (const item of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue
    const file = join(item.parentPath, item.name)
    const path = file.slice(dir.length)
    if (
      !/^\/(?:index\.html|search\.json|assets\/[a-z.-]+|(?:posts\/[a-z0-9-]+|archive|series|works)\/index\.html)$/.test(
        path,
      )
    )
      throw new Error('Unexpected output: ' + path)
    files.set(path.replace(/index\.html$/, ''), readFileSync(file))
  }
  files.set('/robots.txt', Buffer.from('User-agent: *\nDisallow: /\n'))
  return files
}
const types: Record<string, string> = {
  css: 'text/css',
  js: 'text/javascript',
  json: 'application/json',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  txt: 'text/plain',
}
export function server(files: Map<string, Buffer>, port: number) {
  const policies = headers
    // Private previews must never inherit analytics or comment permissions.
    .replace(/(script-src|connect-src) 'self'[^;]*/g, "$1 'self'")
    .replace(/frame-src [^;]*/g, "frame-src 'none'")
    .trim()
    .split('\n')
    .slice(1)
    .map((line) => line.trim().split(/: (.*)/))
  return createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store, private')
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    for (const [key, value] of policies) res.setHeader(key, value)
    const path = req.url?.split('?')[0] || ''
    const data = files.get(path)
    if (
      !data ||
      req.headers.host !== '127.0.0.1:' + port ||
      !['GET', 'HEAD'].includes(req.method || '') ||
      (req.headers['sec-fetch-site'] === 'cross-site' && req.headers['sec-fetch-mode'] !== 'navigate')
    ) {
      res.writeHead(404)
      res.end()
      return
    }
    res.setHeader('Content-Type', types[path.split('.').pop()!] || 'text/html; charset=utf-8')
    res.end(req.method === 'HEAD' ? undefined : data)
  })
}
if (import.meta.main) {
  const proof = process.argv.includes('--proof')
  const port = proof ? 4329 : 4328
  const files = await preview(proof)
  server(files, port).listen(port, '127.0.0.1', () =>
    console.log('Private preview http://127.0.0.1:' + port + '/'),
  )
}
