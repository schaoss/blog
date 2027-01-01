import { lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { assertDir, readRegular, root } from '../archive.ts'
import { parseLibraryPost } from '../library-post.ts'
import { assertUnique, digest, type Post } from '../content.ts'
import { imageType } from '../media.ts'
import { readReleaseConfig } from '../release.ts'
import { generate, measure } from './build.ts'
import type { Media } from './markdown.ts'
import { previewFiles, server } from './preview.ts'

// The local library preview includes both drafts and released articles.
export function readLibrary(dir = join(root, 'content', 'library')) {
  const drafts = join(dir, 'posts')
  const assets = join(dir, 'media')
  for (const path of [dir, drafts, assets]) assertDir(path)
  const references = new Set<string>()
  const posts: Post[] = []
  for (const name of readdirSync(drafts).sort()) {
    if (!/^[a-z0-9-]+\.md$/.test(name)) throw new Error('Unexpected library file')
    const { post, images } = parseLibraryPost(readRegular(join(drafts, name)), name)
    const { status, rights, media } = post.meta
    if (status === 'published' && (rights !== 'cleared' || media !== 'cleared'))
      throw new Error('Uncleared library publication: ' + name)
    for (const filename of images) references.add(filename)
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
    siteName: readReleaseConfig().siteName,
    posts, media: [...media], pages: [], preview: true, library: true,
  })
  console.log({ articles: posts.length, media: files.size, output: '.cache/library' })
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
