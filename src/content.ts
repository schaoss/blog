import { createHash } from 'node:crypto'
import { parse, stringify } from 'yaml'
import { z } from 'zod'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import { visit } from 'unist-util-visit'
import { toString } from 'mdast-util-to-string'
import { caption, figureImage } from './figures.ts'
import { siteOrigin } from './address.ts'

export const series = {
  'frontend-30': { title: '前端三十', readingMode: 'selective' },
  'web-audio': { title: 'JavaScript 音樂漫遊', readingMode: 'sequential' },
} as const
export const projects = {
  'web-audio': { name: 'JavaScript 音樂漫遊', url: 'https://webaudio.garyc.fyi/' },
  'law-rewind': { name: '立法誌', url: 'https://lawrewind.garyc.fyi/' },
  'wall-go': { name: 'Wall Go', url: 'https://wallgo.garyc.fyi/' },
} as const
export const key = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(100)
const short = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .regex(/^[^\u0000-\u001f]+$/)
const day = z.iso.date()
const clearance = z.enum(['pending', 'cleared'])
export const seriesKey = z.enum(['frontend-30', 'web-audio'])
export const seriesEntry = z.strictObject({
  key: seriesKey,
  order: z.number().int().positive(),
  label: short,
})
export const source = z
  .strictObject({
    platform: z.enum(['medium', 'ithome']),
    sourceId: short,
    url: z.url(),
    title: short,
    publishedAt: day,
    timestamp: z.iso.datetime().optional(),
  })
  .superRefine((v, c) => {
    const medium = v.platform === 'medium'
    const base = medium ? 'https://medium.com/p/' : 'https://ithelp.ithome.com.tw/articles/'
    if (!(medium ? /^[0-9a-f]{1,16}$/ : /^\d{8}$/).test(v.sourceId) || v.url !== base + v.sourceId)
      c.addIssue({ code: 'custom', message: 'Invalid source ID or URL' })
    if (v.timestamp && taipeiDay(v.timestamp) !== v.publishedAt)
      c.addIssue({ code: 'custom', message: 'Source timestamp and local date disagree' })
  })
export type Source = z.infer<typeof source>
export const article = z
  .strictObject({
    version: z.literal(1),
    id: key,
    slug: key,
    title: short,
    subtitle: short.optional(),
    summary: short,
    publishedAt: day,
    updatedAt: day.optional(),
    status: z.enum(['draft', 'published']),
    rights: clearance,
    media: clearance,
    topics: z.array(short).default([]),
    series: seriesEntry.optional(),
    sources: z.array(source).default([]),
    projectIds: z.array(z.enum(['web-audio', 'law-rewind', 'wall-go'])).default([]),
    demos: z
      .array(
        z.strictObject({ name: short, url: z.url(), needs: z.array(z.enum(['microphone', 'headphones'])) }),
      )
      .default([]),
  })
  .superRefine((v, c) => {
    const fail = (message: string) => c.addIssue({ code: 'custom', message })
    if (v.updatedAt && v.updatedAt < v.publishedAt) fail('Revision before publication')
    if (v.sources.some((s) => s.publishedAt < v.publishedAt)) fail('Source predates first publication')
    if (v.series && !v.sources.some((s) => s.platform === 'ithome')) fail('Missing iT source')
    if (v.series?.key === 'frontend-30' && !v.sources.some((s) => s.platform === 'medium'))
      fail('Missing Medium source')
    if (
      v.demos.some((d) => !/^https:\/\/webaudio\.garyc\.fyi\/[a-z0-9.-]+\/(?:\?[^\s#]*)?$/.test(d.url)) ||
      (v.demos.length && !v.projectIds.includes('web-audio'))
    )
      fail('Invalid demo')
  })
export type Article = z.infer<typeof article>
export type Post = { meta: Article; body: string }
export const digest = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
export function taipeiDay(iso: string) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei' }).format(new Date(iso))
}
export const formatPost = ({ meta, body }: Post) =>
  '---\n' + stringify(article.parse(meta), { lineWidth: 0 }) + '---\n\n' + body.trim() + '\n'

export function parsePost(text: string): Post {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]+)$/.exec(text)
  if (!match || !match[2].trim() || match[1].length > 64000) throw new Error('Invalid Markdown file')
  const meta = article.parse(parse(match[1], { maxAliasCount: 0, strict: true, uniqueKeys: true }))
  if (adPattern.test(text)) throw new Error('Book promotion detected in ' + meta.id)
  return { meta, body: match[2].trim() }
}

export const parser = unified().use(remarkParse).use(remarkGfm)
export const localFile = /^\/media\/[a-f0-9]{64}\.(png|jpg|gif|webp)$/
export const adPattern =
  /9789864347452|TR6HJrclBPQjXlO5|本系列文已經重新編校|喜歡我文章內容的讀者們，歡迎您前往購買|好評販售中/
export function inspect(body: string) {
  const tree = parser.parse(body)
  const images: { url: string; alt: string }[] = []
  const links: string[] = []
  const code: string[] = []
  const errors = new Set<string>()
  const paragraphs: string[] = []
  visit(tree, (n, index, parent) => {
    if (n.type === 'html') errors.add('raw-html')
    if (n.type === 'imageReference' || n.type === 'linkReference') errors.add('unresolved-reference-style')
    if (n.type === 'image') images.push({ url: n.url, alt: n.alt?.trim() ?? '' })
    if (n.type === 'paragraph') {
      const label = parent && index && figureImage(parent.children[index - 1]) ? caption(n) : undefined
      paragraphs.push(toString(label ?? n, { includeImageAlt: false }).trim())
    }
    if (n.type === 'code') code.push(n.value)
    if (n.type === 'image' || n.type === 'link' || n.type === 'definition') {
      const u = n.url
      if (n.type !== 'image') links.push(u)
      const local = /^\/(?!\/)/.test(u)
      if (
        !u ||
        /[\s\\\u0000-\u001f\u007f]/.test(u) ||
        (!local && !u.startsWith('#') && !/^https?:\/\//i.test(u))
      ) {
        errors.add('unsafe-or-unresolved-url')
      } else {
        const target = URL.parse(u, siteOrigin)
        if (
          !target ||
          target.username ||
          target.password ||
          (local && target.origin !== siteOrigin)
        )
          errors.add('malformed-url')
      }
    }
  })
  return { images, links, code, errors: [...errors], paragraphs }
}

export function assertUnique(metas: Article[]) {
  const seen = new Set<string>()
  for (const m of metas) {
    const ids = ['id:' + m.id, 'slug:' + m.slug, ...m.sources.map((s) => s.platform + ':' + s.sourceId)]
    if (m.series) ids.push(m.series.key + ':' + m.series.order, m.series.key + ':label:' + m.series.label)
    for (const id of ids) {
      if (seen.has(id)) throw new Error('Duplicate ' + id)
      seen.add(id)
    }
  }
}
