import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import {
  assertUnique,
  digest,
  inspect,
  key,
  parsePost,
  projects,
  series,
  taipeiDay,
  type Post,
} from './content.ts'
import { checkCatalog } from './catalog.ts'
import { assertDir, readRegular, root } from './archive.ts'
import { imageType } from './media.ts'
import { buildSeo } from './seo.ts'
import { siteHostname, siteOrigin } from './address.ts'

const schema = z.strictObject({
  siteName: z.string().trim().min(1).max(80),
  frontendReprintConfirmed: z.boolean(),
  approved: z.array(z.strictObject({ id: key, sha256: z.string().regex(/^[a-f0-9]{64}$/) })),
})

function validatePost({ meta: m, body }: Post, confirmed: boolean, slugs: Set<string>, today: string) {
  checkCatalog(m)
  if (m.status !== 'published' || m.rights !== 'cleared' || m.media !== 'cleared')
    throw new Error('Not cleared: ' + m.id)
  if (m.summary === '待補摘要' || body.includes('待補正文')) throw new Error('Unfinished draft: ' + m.id)
  if (m.publishedAt > today || (m.updatedAt && m.updatedAt > today)) throw new Error('Future date: ' + m.id)
  if (
    !confirmed &&
    (m.series?.key === 'frontend-30' || m.id.startsWith('frontend-30-') || m.title.startsWith('前端三十'))
  )
    throw new Error('Publication agreement pending: ' + m.id)
  const { errors, images, links } = inspect(body)
  if (errors.length) throw new Error(m.id + ' ' + errors.join(','))
  for (const link of links) {
    if (link.startsWith('#')) continue
    const target = new URL(link, siteOrigin)
    if (target.hostname === siteHostname) {
      const slug = target.pathname.match(/^\/posts\/([a-z0-9-]+)\/$/)?.[1]
      if (
        target.origin !== siteOrigin ||
        (target.pathname !== '/' && (!slug || !slugs.has(slug)))
      )
        throw new Error('Unknown local destination: ' + m.id)
    }
  }
  return images.map(({ url, alt }) => {
    const file = url.match(/^\/media\/([0-9a-f]{64}\.(?:png|jpg|gif|webp))$/)?.[1]
    if (!file || !alt) throw new Error('Review local image and alt text: ' + m.id)
    return file
  })
}

export function release(
  input: unknown,
  drafts: Map<string, string>,
  today = taipeiDay(new Date().toISOString()),
) {
  const { approved, siteName, frontendReprintConfirmed } = schema.parse(input)
  const selected = approved.map(({ id, sha256 }) => {
    const bytes = drafts.get(id)
    if (!bytes || digest(bytes) !== sha256) throw new Error('Approval hash mismatch: ' + id)
    const post = parsePost(bytes)
    if (post.meta.id !== id) throw new Error('ID mismatch: ' + id)
    return post
  })
  const metas = selected.map((p) => p.meta)
  assertUnique(metas)
  const slugs = new Set(metas.map((m) => m.slug))
  const assets = [
    ...new Set(selected.flatMap((p) => validatePost(p, frontendReprintConfirmed, slugs, today))),
  ].sort()
  const posts = selected.toSorted(
    (a, b) => b.meta.publishedAt.localeCompare(a.meta.publishedAt) || a.meta.id.localeCompare(b.meta.id),
  )
  const { pages, rss, sitemap, robots } = buildSeo(
    posts.map((p) => p.meta),
    siteName,
  )
  const collections = Object.entries(series).flatMap(([id, info]) => {
    const members = metas
      .filter((m) => m.series?.key === id)
      .sort((a, b) => a.series!.order - b.series!.order)
    if (!members.length) return []
    return [
      {
        id,
        ...info,
        items: members.map((m, i) => ({
          id: m.id,
          slug: m.slug,
          label: m.series!.label,
          previous: members[i - 1]?.slug ?? null,
          next: members[i + 1]?.slug ?? null,
        })),
      },
    ]
  })
  const works = Object.entries(projects).flatMap(([id, info]) => {
    const postIds = metas.filter((m) => m.projectIds.some((k) => k === id)).map((m) => m.id)
    return postIds.length ? [{ id, ...info, postIds }] : []
  })
  const search = posts.map(({ meta: m, body }) => ({
    id: m.id,
    slug: m.slug,
    title: m.title,
    publishedAt: m.publishedAt,
    summary: m.summary,
    topics: m.topics,
    text: inspect(body).paragraphs.join('\n'),
  }))
  return {
    catalog: { version: 1, siteName, posts, pages, collections, works, search, assets },
    rss,
    sitemap,
    robots,
  }
}

export function readRelease(dir = join(root, 'content')) {
  assertDir(dir)
  const config = schema.parse(JSON.parse(readRegular(join(dir, 'release.json'))))
  const drafts = new Map<string, string>()
  const allowed = new Set(config.approved.map((a) => a.id + '.md'))
  const posts = join(dir, 'posts')
  if (existsSync(posts)) {
    assertDir(posts)
    for (const file of readdirSync(posts)) {
      if (!allowed.has(file)) throw new Error('Unapproved file in public posts directory')
      drafts.set(file.slice(0, -3), readRegular(join(posts, file)))
    }
  }
  const result = release(config, drafts)
  const media = join(dir, 'media')
  if (existsSync(media)) {
    assertDir(media)
    if (readdirSync(media).some((f) => !result.catalog.assets.includes(f)))
      throw new Error('Unreferenced media')
  }
  for (const file of result.catalog.assets) {
    const path = join(media, file)
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.size > 12 * 1024 * 1024) throw new Error('Invalid media file')
    const data = readFileSync(path)
    if (digest(data) + '.' + imageType(data) !== file) throw new Error('Media hash mismatch')
  }
  return result
}
