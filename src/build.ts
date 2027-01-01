import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { assertDir, json, readRegular, root } from './archive.ts'
import { readRelease } from './release.ts'

export function build() {
  const { catalog, rss, sitemap, robots } = readRelease()
  const cache = join(root, '.cache')
  if (!existsSync(cache)) mkdirSync(cache)
  assertDir(cache)
  const outputs: Record<string, string> = {
    'catalog.json': json(catalog),
    'rss.xml': rss,
    'sitemap.xml': sitemap,
    'robots.txt': robots,
    _headers: readRegular(join(root, 'data', '_headers')),
  }
  // Local inputs for the future site build. Never use this directory as a web root.
  for (const [file, bytes] of Object.entries(outputs)) {
    const tmp = join(cache, file + '.' + process.pid)
    writeFileSync(tmp, bytes, { flag: 'wx' })
    renameSync(tmp, join(cache, file))
  }
  console.log({ approved: catalog.posts.length, assets: catalog.assets.length, output: '.cache' })
}
if (import.meta.main) build()
