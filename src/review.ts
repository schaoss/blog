import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { visit } from 'unist-util-visit'
import { digest, formatPost, inspect, key, parsePost, parser } from './content.ts'

const text = z.string().trim().min(1).max(2000)
const review = z.strictObject({
  id: key.refine((id) => !id.startsWith('frontend-30-')),
  summary: text,
  content: text,
  images: z.array(
    z.strictObject({
      alt: text.max(350).regex(/^[^\n\r]+$/),
      kind: z.enum(['screenshot', 'diagram', 'photo', 'illustration', 'animation', 'other']),
      review: text,
      hold: z.boolean().optional(),
    }),
  ),
})
const sha = z.string().regex(/^[a-f0-9]{64}$/)
const receipt = review.extend({ before: sha, after: sha })
export type Review = z.infer<typeof review>
type Receipt = z.infer<typeof receipt>
type Row = { id: string; draftHash: string; images: { url: string; alt: string }[] }

function read(path: string) {
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > 4000000) throw new Error('Unsafe review input')
  return readFileSync(path, 'utf8')
}
function replace(path: string, value: string) {
  const tmp = path + '.' + process.pid
  writeFileSync(tmp, value, { flag: 'wx', mode: 0o600 })
  renameSync(tmp, path)
}

export function reviewPost(raw: string, item: Review) {
  const { meta, body } = parsePost(raw)
  if (
    meta.status !== 'draft' ||
    meta.series?.key === 'frontend-30' ||
    meta.id.startsWith('frontend-30-') ||
    meta.id !== item.id
  )
    throw new Error('Out of scope: ' + meta.id)
  const updated = replaceImageAlts(body, item.images)
  const output = formatPost({ meta: { ...meta, summary: item.summary }, body: updated })
  if (parsePost(output).body !== updated) throw new Error('Unexpected Markdown change: ' + meta.id)
  return output
}

export function replaceImageAlts(body: string, images: { alt: string }[]) {
  const before = inspect(body)
  if (before.errors.length || before.images.length !== images.length)
    throw new Error('Image count or syntax mismatch')
  const ranges: { start: number; end: number; alt: string }[] = []
  visit(parser.parse(body), 'image', (n) => {
    const start = n.position?.start.offset,
      end = n.position?.end.offset
    if (start === undefined || end === undefined) throw new Error('Missing position')
    const match = /^!\[(?:\\.|[^\]])*\](?=\()/.exec(body.slice(start, end))
    if (!match) throw new Error('Unsupported image notation')
    // Escape punctuation that can turn labels into emphasis, HTML or new links.
    const alt = images[ranges.length].alt.replace(/[\\[\]*_~<>`&]/g, '\\$&')
    ranges.push({ start, end: start + match[0].length, alt })
  })
  let updated = body
  for (const { start, end, alt } of ranges.reverse())
    updated = updated.slice(0, start) + '![' + alt + ']' + updated.slice(end)
  const after = inspect(updated)
  if (
    !isDeepStrictEqual(after, {
      ...before,
      images: before.images.map((img, i) => ({ ...img, alt: images[i].alt })),
    })
  )
    throw new Error('Unintended changes to Markdown')
  return updated
}

export function reviewed(dir: string): Receipt[] {
  const path = join(dir, 'reviews.v1.json')
  if (!existsSync(path)) return []
  const rows = z
    .array(receipt)
    .length(44)
    .parse(JSON.parse(read(path)))
  if (new Set(rows.map((r) => r.id)).size !== 44) throw new Error('Duplicate review')
  return rows
}

export function replayReviews(files: Map<string, string>, dir: string) {
  for (const r of reviewed(dir)) {
    const path = 'posts/' + r.id + '.md'
    const raw = files.get(path)
    if (!raw || digest(raw) !== r.before) throw new Error('Review input changed: ' + r.id)
    const out = reviewPost(raw, r)
    if (digest(out) !== r.after) throw new Error('Review checksum mismatch: ' + r.id)
    files.set(path, out)
  }
}

export function applyReviews(dir: string) {
  if (!lstatSync(dir).isDirectory() || !lstatSync(join(dir, 'posts')).isDirectory())
    throw new Error('Unsafe path')
  const index: Row[] = JSON.parse(read(join(dir, 'inventory.json'))).rows
  const scope = index.filter((r) => !r.id.startsWith('frontend-30-'))
  const prior = reviewed(dir)
  const notes: Review[] = prior.length
    ? prior
    : ['medium', 'audio-a', 'audio-b'].flatMap((group) =>
        z.array(review).parse(JSON.parse(read(join(dir, 'review-' + group + '.json')))),
      )
  const batch = new Map(notes.map((r) => [r.id, r]))
  if (
    scope.length !== 44 ||
    notes.length !== 44 ||
    batch.size !== 44 ||
    new Set(scope.map((r) => r.id)).size !== 44
  )
    throw new Error('Expected 44 distinct articles')
  const pending = new Map<string, string>()
  const receipts = scope.map((row) => {
    const item = batch.get(row.id)
    if (!item || item.images.length !== row.images.length)
      throw new Error('Review coverage mismatch: ' + row.id)
    const file = join(dir, 'posts', row.id + '.md')
    const raw = read(file)
    const record = prior.find((r) => r.id === row.id)
    if (record && record.before !== row.draftHash) throw new Error('Archive changed: ' + row.id)
    if (record && record.after === digest(raw)) return record
    if (digest(raw) !== row.draftHash) throw new Error('Preserved edited file: ' + row.id)
    const images = inspect(parsePost(raw).body).images
    if (
      !isDeepStrictEqual(
        images,
        row.images.map(({ url, alt }) => ({ url, alt })),
      )
    )
      throw new Error('Image order mismatch: ' + row.id)
    const out = reviewPost(raw, item)
    if (record && record.after !== digest(out)) throw new Error('Mismatched output: ' + row.id)
    pending.set(file, out)
    return { ...item, before: row.draftHash, after: digest(out) }
  })
  if (!prior.length) replace(join(dir, 'reviews.v1.json'), JSON.stringify(receipts, null, 2) + '\n')
  for (const [file, value] of pending) replace(file, value)
  const images = notes.flatMap((r) => r.images)
  return {
    articles: batch.size,
    changed: pending.size,
    images: images.length,
    held: images.filter((img) => img.hold).length,
  }
}
