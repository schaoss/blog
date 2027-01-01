import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { digest, formatPost, inspect, parsePost } from './content.ts'
import { replaceImageAlts } from './review.ts'

const sha = z.string().regex(/^[a-f0-9]{64}$/)
const description = z.string().trim().min(1).max(350).regex(/^[^\r\n]+$/)
const image = z.strictObject({
  url: z.url(),
  sha256: sha,
  originalAlt: z.string(),
  alt: description,
  kind: z.enum(['照片', '截圖', '圖解', '迷因', '動圖', '漫畫']),
  action: z.enum(['查來源', '核對原稿', '核對授權', '建議替換', '需去識別']),
  review: description,
})
const receipt = z.strictObject({
  id: z.string().regex(/^frontend-30-(?:0[1-9]|[12]\d|30|summary)$/),
  before: sha,
  after: sha,
  images: z.array(image).nonempty(),
})
export type Proof = z.infer<typeof receipt>

// This is a local viewing record only. It cannot clear rights or add a release.
export function proofReviews(dir: string): Proof[] {
  const path = join(dir, 'proof-reviews.v1.json')
  if (!existsSync(path)) return []
  const stat = lstatSync(path)
  if (!stat.isFile() || stat.size > 1_000_000) throw new Error('Invalid proof review file')
  const batch = z.strictObject({
    scope: z.literal('local-only'),
    posts: z.array(receipt).length(31),
  }).parse(JSON.parse(readFileSync(path, 'utf8')))
  const images = batch.posts.flatMap((p) => p.images)
  if (new Set(batch.posts.map((p) => p.id)).size !== 31 || images.length !== 84 ||
      new Set(images.map((i) => i.url)).size !== images.length)
    throw new Error('Incomplete or duplicate proof review')
  return batch.posts
}

// The two checksums bracket only an alt-text edit, after any recorded errata.
export function proofDraft(raw: string, entry: Proof, reverse = false) {
  const { meta, body } = parsePost(raw)
  const images = inspect(body).images
  if (meta.id !== entry.id || meta.series?.key !== 'frontend-30' ||
      meta.status !== 'draft' || meta.media !== 'pending' || meta.rights !== 'pending' ||
      digest(raw) !== (reverse ? entry.after : entry.before) ||
      entry.images.length !== images.length ||
      entry.images.some((img, i) => img.url !== images[i].url ||
        images[i].alt !== (reverse ? img.alt : img.originalAlt)))
    throw new Error('Proof draft or image order changed: ' + entry.id)
  const target = entry.images.map((img) => ({ alt: reverse ? img.originalAlt : img.alt }))
  const result = formatPost({ meta, body: replaceImageAlts(body, target) })
  if (digest(result) !== (reverse ? entry.before : entry.after))
    throw new Error('Unexpected proof changes: ' + entry.id)
  return result
}

export function replayProofs(files: Map<string, string>, dir: string) {
  for (const entry of proofReviews(dir)) {
    const name = 'posts/' + entry.id + '.md'
    const raw = files.get(name)
    if (!raw) throw new Error('Missing proof draft: ' + entry.id)
    files.set(name, proofDraft(raw, entry))
  }
}
