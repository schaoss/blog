import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { archiveDir, assertDir, json, readRegular } from './archive.ts'
import { digest } from './content.ts'
import { proofReviews } from './proof.ts'

const limit = 12 * 1024 * 1024
const medium = /^https:\/\/cdn-images-1\.medium\.com\/max\/(600|800|1200)\/([\w.*-]+)$/
const imgur = /^https:\/\/i\.imgur\.com\/[A-Za-z0-9]+\.(?:jpg|png|gif)$/
const youtube = /^https:\/\/img\.youtube\.com\/vi\/[\w-]{11}\/0\.jpg$/
export function variants(url: string) {
  const m = url.match(medium)
  if (m && !m[2].startsWith('.')) {
    const path = '/v2/resize:fit:' + m[1] + '/' + m[2]
    return [url, 'https://cdn-images-1.medium.com' + path, 'https://miro.medium.com' + path]
  }
  if (imgur.test(url)) return [url]
  if (youtube.test(url)) return [url, url.replace('img.youtube.com', 'i.ytimg.com')]
  throw new Error('Unapproved image URL')
}

export function imageType(data: Buffer) {
  const magic = data.subarray(0, 12).toString('hex')
  if (magic.startsWith('89504e470d0a1a0a')) return 'png'
  if (magic.startsWith('ffd8ff')) return 'jpg'
  if (/^47494638(37|39)61/.test(magic)) return 'gif'
  if (/^52494646.{8}57454250/.test(magic)) return 'webp'
  throw new Error('unsupported-file')
}

async function pull(url: string) {
  const allowed = variants(url)
  let current = url
  for (let hop = 0; hop < 3; hop++) {
    const response = await fetch(current, {
      redirect: 'manual',
      signal: AbortSignal.timeout(18000),
      headers: { accept: 'image/png, image/jpeg, image/gif, image/webp' },
    })
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel()
      const next = new URL(response.headers.get('location') ?? '', current).href
      if (!allowed.includes(next) || next === current) throw new Error('redirect-needs-review')
      current = next
      continue
    }
    if (
      response.status !== 200 ||
      !response.body ||
      !response.headers.get('content-type')?.startsWith('image/')
    ) {
      await response.body?.cancel()
      throw new Error('response-' + response.status)
    }
    const chunks: Buffer[] = []
    let total = 0
    for await (const chunk of response.body) {
      total += chunk.byteLength
      if (total > limit) throw new Error('size-limit')
      chunks.push(Buffer.from(chunk))
    }
    const bytes = Buffer.concat(chunks)
    return { bytes, type: imageType(bytes) }
  }
  throw new Error('redirect-limit')
}

function sourceUrls() {
  assertDir(archiveDir)
  const rows: { id: string; images: { url: string }[] }[] = JSON.parse(
    readRegular(join(archiveDir, 'inventory.json')),
  ).rows
  const urls = [...new Set(rows.flatMap((r) => r.images.map((i) => i.url)))].sort()
  if (urls.length > 250) throw new Error('Review batch size')
  urls.forEach(variants)
  return { rows, urls }
}
type MediaRecord =
  | { url: string; file: string; size: number; sha256: string }
  | { url: string; error: string }
export function verifyMedia() {
  const { rows, urls } = sourceUrls()
  const dir = join(archiveDir, 'media')
  assertDir(dir)
  const files: MediaRecord[] = JSON.parse(readRegular(join(dir, 'manifest.json')))
  const proofs = new Map(proofReviews(archiveDir).flatMap((p) =>
    p.images.map((img) => [img.url, img.sha256] as const),
  ))
  const missing = new Set<string>()
  if (files.length !== urls.length) throw new Error('Incomplete media manifest')
  for (const [i, entry] of files.entries()) {
    if (entry.url !== urls[i]) throw new Error('Source URL mismatch')
    if ('error' in entry) {
      missing.add(entry.url)
      continue
    }
    if (!/^[a-f0-9]{64}\.(jpg|png|webp|gif)$/.test(entry.file)) throw new Error('Invalid file name')
    const path = join(dir, entry.file)
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > limit || stat.size !== entry.size) throw new Error('Invalid media file')
    const data = readFileSync(path)
    if (entry.file !== digest(entry.url) + '.' + imageType(data) || entry.sha256 !== digest(data))
      throw new Error('Media checksum mismatch')
    if (proofs.has(entry.url) && proofs.get(entry.url) !== entry.sha256)
      throw new Error('Image no longer matches the proof review')
    proofs.delete(entry.url)
  }
  if (proofs.size) throw new Error('Missing proof image')
  return {
    urls: urls.length,
    verified: urls.length - missing.size,
    missing: missing.size,
    affected: rows.filter((r) => r.images.some((i) => missing.has(i.url))).map((r) => r.id),
  }
}

export async function backup() {
  const { urls } = sourceUrls()
  const dir = join(archiveDir, 'media')
  if (!existsSync(dir)) mkdirSync(dir, { mode: 0o700 })
  assertDir(dir)
  let position = 0
  const manifest = join(dir, 'manifest.json')
  if (existsSync(manifest)) verifyMedia()
  const results: MediaRecord[] = []
  const throttled = new Set<string>()
  async function run() {
    while (position < urls.length) {
      const i = position++
      const url = urls[i]
      const name = digest(url)
      const cached = ['png', 'gif', 'webp', 'jpg']
        .map((ext) => name + '.' + ext)
        .find((file) => existsSync(join(dir, file)))
      if (cached) {
        const path = join(dir, cached)
        if (!lstatSync(path).isFile()) throw new Error('Unexpected cache entry')
        const bytes = readFileSync(path)
        if (!cached.endsWith('.' + imageType(bytes))) throw new Error('Cache mismatch')
        results[i] = { url, file: cached, size: bytes.length, sha256: digest(bytes) }
        continue
      }
      const host = new URL(url).hostname
      if (throttled.has(host)) {
        results[i] = { url, error: 'deferred-429' }
        continue
      }
      try {
        const { bytes, type } = await pull(url)
        const file = name + '.' + type
        const tmp = join(dir, '.' + name + '.' + process.pid)
        writeFileSync(tmp, bytes, { mode: 0o600, flag: 'wx' })
        renameSync(tmp, join(dir, file))
        results[i] = { url, file, size: bytes.length, sha256: digest(bytes) }
      } catch (e) {
        const error = e instanceof Error ? e.message : 'read-failed'
        if (error === 'response-429') throttled.add(host)
        results[i] = { url, error }
      }
      await pause(1500)
    }
  }
  await run()
  const temp = join(dir, '.manifest-' + process.pid)
  writeFileSync(temp, json(results), { mode: 0o600, flag: 'wx' })
  renameSync(temp, join(dir, 'manifest.json'))
  const failed = results.filter((r) => 'error' in r)
  console.log({ total: urls.length, cached: results.length - failed.length, failed: failed.length })
  if (failed.length) process.exitCode = 1
}

if (import.meta.main) await backup()
