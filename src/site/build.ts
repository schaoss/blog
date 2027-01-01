import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  writeFileSync,
  renameSync,
  readdirSync,
} from 'node:fs'
import sharp from 'sharp'
import { join } from 'node:path'
import { archiveDir, assertDir, json, readRegular, root } from '../archive.ts'
import { digest, inspect, type Post } from '../content.ts'
import { proofReviews } from '../proof.ts'
import { localFile } from './markdown.ts'
import { readRelease } from '../release.ts'
import { siteOrigin } from '../address.ts'
import type { Media, MediaEntry } from './markdown.ts'

type Seo = ReturnType<typeof readRelease>['catalog']['pages']
type Snapshot = {
  siteName: string
  posts: Post[]
  pages: Seo
  media: Array<[string, MediaEntry]>
} & (
  | { preview: false; proof?: never; library?: never }
  | { preview: true; proof?: boolean; library?: never }
  | { preview: true; proof?: never; library: true }
)
export type Data = Snapshot & {
  wordmark: string
  favicons: boolean
  portraits: boolean
  thumbnails: boolean
}

export const headers = readRegular(join(root, 'data', '_headers'))
export async function measure(src: string, bytes: Buffer) {
  const { width, height } = await sharp(bytes).metadata()
  return { src, width, height }
}

// Use a single decoded frame from each approved GIF. The original loads only on request.
export async function articleMedia(files: Map<string, Buffer>) {
  const media: Media = new Map()
  const posters = new Map<string, Buffer>()
  for (const [src, bytes] of files) {
    const entry = await measure(src, bytes)
    if (!src.endsWith('.gif')) {
      media.set(src, entry)
      continue
    }
    const { pages = 1 } = await sharp(bytes).metadata()
    const still = await sharp(bytes, { page: Math.floor(pages / 3), pages: 1 })
      .webp({ lossless: true })
      .toBuffer()
    const poster = '/assets/still-' + digest(still) + '.webp'
    posters.set(poster, still)
    media.set(src, { ...entry, poster })
  }
  return { media, posters }
}

function siteAssets(preview: boolean) {
  const dir = join(root, 'assets')
  assertDir(dir)
  const assets = ['base.css', 'site.css', 'mode.js', 'site.js']
  if (!preview) assets.push('analytics.js', 'comments.js', 'comments.css')
  function group(files: string[]) {
    const found = files.filter((file) => existsSync(join(dir, file)))
    if (!found.length) return false
    if (found.length !== files.length) throw new Error('Incomplete artwork set: ' + files[0])
    assets.push(...files)
    return true
  }
  const favicons = group(
    ['light', 'dark'].flatMap((mode) => ['svg', 'png'].map((ext) => 'g-tab-' + mode + '.' + ext)),
  )
  const portraits = group(['curls', 'ball', 'bucket'].map((k) => 'gary-' + k + '-mist.svg'))
  const thumbnails = group(['code', 'mail', 'chat', 'people', 'sound'].map((k) => 'thumb-' + k + '.svg'))
  for (const file of assets)
    if (!lstatSync(join(dir, file)).isFile()) throw new Error('Invalid site asset: ' + file)
  const logo = join(dir, 'gc-groupchat-a.svg')
  const wordmark = existsSync(logo) ? readRegular(logo).replace(' color="#192135"', '') : ''
  return { assets, artwork: { wordmark, favicons, portraits, thumbnails } }
}

function validateProof(input: Snapshot) {
  const records = proofReviews(archiveDir)
  const allowed = new Map(records.flatMap((p) => p.images).map((img) => [img.url, img]))
  // Without a complete local review only the original text-only mode is permitted.
  if (!records.length) {
    if (input.media.some(([, file]) => file !== null)) throw new Error('Unreviewed proof media')
    return
  }
  for (const [url, file] of input.media) {
    if (!allowed.delete(url) || !file || !localFile.test(file.src) ||
        !file.src.startsWith('/media/' + digest(url) + '.'))
      throw new Error('Unexpected proof media')
  }
  if (allowed.size) throw new Error('Missing proof media')
}

export async function generate(input: Snapshot) {
  // Make the data source and output path an inseparable pair. Never use environment flags to switch them.
  const { preview, posts, proof = false, library = false } = input
  const base = preview && !library ? archiveDir : root
  assertDir(base)
  if (
    (proof && !preview) || (library && (!preview || proof)) ||
    posts.some((p) =>
      preview
        ? (p.meta.status !== 'draft' && (!library || p.meta.rights !== 'cleared' || p.meta.media !== 'cleared')) ||
          (p.meta.series?.key === 'frontend-30') !== proof
        : p.meta.status !== 'published' || p.meta.rights !== 'cleared' || p.meta.media !== 'cleared',
    )
  )
    throw new Error('Invalid build target')
  if (proof) validateProof(input)
  const cache = join(base, '.cache')
  if (!existsSync(cache)) mkdirSync(cache, { mode: 0o700 })
  assertDir(cache)
  const snapshot = join(cache, library ? 'library.json' : proof ? 'proof.json' : 'site.json')
  const outDir = library ? join(cache, 'library') : join(base, proof ? '.proof' : preview ? '.preview' : 'dist')
  if (existsSync(outDir)) assertDir(outDir)
  const { assets, artwork } = siteAssets(preview)
  const data: Data = { ...input, ...artwork }
  const tmp = snapshot + '.' + process.pid
  writeFileSync(tmp, json(data), { mode: 0o600, flag: 'wx' })
  renameSync(tmp, snapshot)
  process.env.ASTRO_TELEMETRY_DISABLED = '1'
  const { build } = await import('astro')
  await build({
    root,
    outDir,
    configFile: false,
    site: siteOrigin,
    logLevel: 'error',
    publicDir: join(root, '.no-public-assets'),
    trailingSlash: 'always',
    output: 'static',
    vite: {
      build: { copyPublicDir: false },
      environments: { prerender: { resolve: { noExternal: true } } },
      define: { __BLOG_SNAPSHOT__: JSON.stringify(snapshot) },
    },
  })
  assertDir(outDir)
  mkdirSync(join(outDir, 'assets'), { recursive: true })
  for (const asset of assets) copyFileSync(join(root, 'assets', asset), join(outDir, 'assets', asset))
  const index = posts.map(({ meta: m, body }) => ({
    title: m.title,
    url: '/posts/' + m.slug + '/',
    publishedAt: m.publishedAt,
    text: [m.summary, ...m.topics, ...inspect(body).paragraphs].join('\n'),
  }))
  writeFileSync(join(outDir, 'search.json'), JSON.stringify(index))
  const expected = new Set([
    'index.html',
    'archive/index.html',
    'series/index.html',
    'works/index.html',
    'search.json',
    ...assets.map((file) => 'assets/' + file),
    ...posts.map((p) => 'posts/' + p.meta.slug + '/index.html'),
  ])
  for (const entry of readdirSync(outDir, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue
    const name = join(entry.parentPath, entry.name).slice(outDir.length + 1)
    if (!entry.isFile() || !expected.delete(name)) throw new Error('Unexpected static file: ' + name)
    if (
      name.endsWith('.html') &&
      readRegular(join(outDir, name)).includes('data-preview="local"') !== preview
    )
      throw new Error('Wrong visibility: ' + name)
  }
  if (expected.size) throw new Error('Missing static files')
  return outDir
}

export async function production() {
  const {
    catalog: { siteName, posts, pages },
    mediaFiles,
    rss,
    sitemap,
    robots,
  } = readRelease()
  const { media, posters } = await articleMedia(
    new Map([...mediaFiles].map(([file, bytes]) => ['/media/' + file, bytes])),
  )
  const dir = await generate({ siteName, posts, pages, media: [...media], preview: false })
  for (const [path, bytes] of posters) writeFileSync(join(dir, path), bytes, { flag: 'wx' })
  if (mediaFiles.size) mkdirSync(join(dir, 'media'))
  for (const [file, bytes] of mediaFiles) writeFileSync(join(dir, 'media', file), bytes)
  for (const [name, body] of Object.entries({
    'robots.txt': robots,
    'rss.xml': rss,
    'sitemap.xml': sitemap,
    _headers: headers,
  }))
    writeFileSync(join(dir, name), body)
  console.log({ published: posts.length, media: mediaFiles.size, output: 'dist' })
}
if (import.meta.main) await production()
