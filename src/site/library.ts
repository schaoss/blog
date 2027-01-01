import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { assertDir, readRegular, root } from '../archive.ts'
import { visit } from 'unist-util-visit'
import { assertUnique, digest, inspect, parser, parsePost, type Post } from '../content.ts'
import { imageType } from '../media.ts'
import { readRelease } from '../release.ts'
import { generate, measure } from './build.ts'
import { localFile, type Media } from './markdown.ts'
import { previewFiles, server } from './preview.ts'

// Repository drafts are readable in Git and never selected by the release loader.
export function readLibrary(dir = join(root, 'content', 'library')) {
  const drafts = join(dir, 'posts')
  const assets = join(dir, 'media')
  for (const path of [dir, drafts, assets]) assertDir(path)
  const references = new Set<string>()
  const posts: Post[] = []
  for (const name of readdirSync(drafts).sort()) {
    if (!/^[a-z0-9-]+\.md$/.test(name)) throw new Error('Unexpected library file')
    const post = parsePost(readRegular(join(drafts, name)))
    const { meta, body } = post
    if (name !== meta.id + '.md' || meta.status !== 'draft' || meta.series?.key === 'frontend-30' ||
        meta.id.startsWith('frontend-30-') || meta.slug.startsWith('frontend-30-') ||
        meta.title.startsWith('前端三十'))
      throw new Error('Unexpected library article: ' + name)
    // Normalize only parsed image destinations, never examples in code fences.
    const offsets: number[] = []
    visit(parser.parse(body), 'image', ({ url, alt, position }) => {
      const src = url.slice(2)
      const end = position?.end.offset
      if (!url.startsWith('../media/') || !localFile.test(src) || !alt?.trim() ||
          end === undefined || !body.slice(0, end).endsWith('](' + url + ')'))
        throw new Error('Invalid library image: ' + name)
      offsets.push(end - 1 - url.length)
      references.add(src.slice('/media/'.length))
    })
    for (const i of offsets.reverse()) post.body = post.body.slice(0, i) + post.body.slice(i + 2)
    if (inspect(post.body).errors.length) throw new Error('Invalid article: ' + name)
    posts.push(post)
  }
  assertUnique(posts.map((p) => p.meta))
  const files = new Map<string, Buffer>()
  for (const name of readdirSync(assets)) {
    if (!references.has(name)) throw new Error('Unexpected library image')
    const path = join(assets, name)
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > 12 * 1024 * 1024) throw new Error('Invalid library file')
    const bytes = readFileSync(path)
    if (name !== digest(bytes) + '.' + imageType(bytes)) throw new Error('Library image changed')
    files.set('/media/' + name, bytes)
  }
  if (files.size !== references.size) throw new Error('Missing library images')
  posts.sort((a, b) => b.meta.publishedAt.localeCompare(a.meta.publishedAt) ||
    (b.meta.series?.order ?? 0) - (a.meta.series?.order ?? 0))
  return { posts, files }
}

export async function library() {
  const { posts, files } = readLibrary()
  const media: Media = new Map()
  for (const [src, bytes] of files) media.set(src, await measure(src, bytes))
  const dir = await generate({
    siteName: readRelease().catalog.siteName,
    posts, media: [...media], pages: [], preview: true, library: true,
  })
  console.log({ drafts: posts.length, media: files.size, output: '.cache/library' })
  return previewFiles(dir, files)
}

if (import.meta.main) {
  const files = await library()
  if (process.argv.includes('--serve')) {
    const port = 4330
    server(files, port).listen(port, '127.0.0.1', () =>
      console.log('Library preview http://127.0.0.1:' + port + '/'),
    )
  }
}
