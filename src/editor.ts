import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { archiveDir, assertDir, readRegular } from './archive.ts'
import { article, digest, formatPost, inspect, key, parsePost, taipeiDay } from './content.ts'

export function createDraft(id: string, title: string, dir = archiveDir) {
  key.parse(id)
  assertDir(dir)
  assertDir(join(dir, 'posts'))
  if (existsSync(join(dir, 'posts', id + '.md'))) throw new Error('Already in the archive')
  const meta = article.parse({
    version: 1,
    id,
    slug: id,
    title,
    summary: '待補摘要',
    publishedAt: taipeiDay(new Date().toISOString()),
    status: 'draft',
    rights: 'pending',
    media: 'pending',
  })
  const drafts = join(dir, 'drafts')
  if (!existsSync(drafts)) mkdirSync(drafts, { mode: 0o700 })
  assertDir(drafts)
  const path = join(drafts, id + '.md')
  writeFileSync(path, formatPost({ meta, body: '待補正文' }), { flag: 'wx', mode: 0o600 })
  return path
}

export function review(id: string, dir = archiveDir) {
  key.parse(id)
  assertDir(dir)
  const paths = ['drafts', 'posts']
    .map((sub) => join(dir, sub))
    .filter((sub) => existsSync(join(sub, id + '.md')))
  if (paths.length !== 1) throw new Error('Expected exactly one draft')
  assertDir(paths[0])
  const raw = readRegular(join(paths[0], id + '.md'))
  const { meta, body } = parsePost(raw)
  if (id !== meta.id) throw new Error('ID mismatch')
  const { images, code, errors, links } = inspect(body)
  return {
    id,
    sha256: digest(raw),
    status: meta.status,
    rights: meta.rights,
    media: meta.media,
    checkAgreement: meta.series?.key === 'frontend-30',
    publishedAt: meta.publishedAt,
    unfinished: meta.summary === '待補摘要' || body.includes('待補正文'),
    issues: errors,
    codeBlocks: code.length,
    images: images.length,
    missingAlt: images.filter((i) => !i.alt).length,
    remoteImages: images.filter((i) => !i.url.startsWith('/media/')).length,
    httpLinks: links.filter((l) => l.startsWith('http:')).length,
  }
}

if (import.meta.main) {
  const [, , action, id, ...title] = process.argv
  if (action === 'new') console.log(createDraft(id, title.join(' ')))
  else if (action === 'review') console.log(review(id))
  else throw new Error('Expected new or review')
}
