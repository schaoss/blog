import { existsSync, lstatSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { digest, formatPost, inspect, key, parsePost } from './content.ts'
import { proofDraft, proofReviews } from './proof.ts'

const record = z.strictObject({
  id: key,
  date: z.iso.date(),
  before: z.string().regex(/^[a-f0-9]{64}$/),
  after: z.string().regex(/^[a-f0-9]{64}$/),
  changedCodeBlocks: z.number().int().nonnegative(),
  changes: z
    .array(
      z.strictObject({
        page: z.string(),
        note: z.string(),
        old: z.string().min(1),
        replacement: z.string().min(1),
      }),
    )
    .min(1),
})
type Revision = z.infer<typeof record>

export function revise(original: string, r: Omit<Revision, 'after'>) {
  if (digest(original) !== r.before) throw new Error('Original draft changed: ' + r.id)
  const post = parsePost(original)
  if (post.meta.id !== r.id || post.meta.status !== 'draft')
    throw new Error('Expected private draft: ' + r.id)
  const old = inspect(post.body)
  for (const change of r.changes) {
    const pieces = post.body.split(change.old)
    if (pieces.length !== 2) throw new Error('Ambiguous correction at ' + r.id + ' ' + change.page)
    post.body = pieces.join(change.replacement)
  }
  post.meta.updatedAt = r.date
  const result = formatPost(post)
  const next = inspect(parsePost(result).body)
  if (
    next.errors.length ||
    next.code.length !== old.code.length ||
    next.code.filter((s, i) => s !== old.code[i]).length !== r.changedCodeBlocks ||
    JSON.stringify(next.images) !== JSON.stringify(old.images)
  )
    throw new Error('Unexpected changes to code or images: ' + r.id)
  return result
}

export function ledger(dir: string) {
  const file = join(dir, 'errata.json')
  if (!existsSync(file)) return []
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > 1000000) throw new Error('Invalid errata file')
  const records = z.array(record).parse(JSON.parse(readFileSync(file, 'utf8')))
  if (new Set(records.map((r) => r.id)).size !== records.length) throw new Error('Duplicate errata')
  return records
}

export function replay(files: Map<string, string>, dir: string) {
  for (const r of ledger(dir)) {
    const path = 'posts/' + r.id + '.md'
    const fresh = files.get(path)
    if (!fresh) throw new Error('Missing original ' + r.id)
    const out = revise(fresh, r)
    if (digest(out) !== r.after) throw new Error('Correction checksum mismatch: ' + r.id)
    files.set(path, out)
  }
}

// Validate the whole batch before any writes. Each rename can safely be retried.
export function applyCorrections(dir: string) {
  const records = ledger(dir)
  if (!records.length) throw new Error('Missing local errata ledger')
  if (!lstatSync(dir).isDirectory() || !lstatSync(join(dir, 'posts')).isDirectory())
    throw new Error('Unsafe path')
  const pending = new Map<string, string>()
  const proofs = new Map(proofReviews(dir).map((p) => [p.id, p]))
  for (const r of records) {
    const path = join(dir, 'posts', r.id + '.md')
    if (!lstatSync(path).isFile()) throw new Error('Unsafe file')
    const raw = readFileSync(path, 'utf8')
    const proof = proofs.get(r.id)
    if (proof) {
      if (digest(proofDraft(raw, proof, true)) !== r.after)
        throw new Error('Unexpected proof base: ' + r.id)
      continue
    }
    if (digest(raw) === r.after) continue
    const out = revise(raw, r)
    if (digest(out) !== r.after) throw new Error('Correction checksum mismatch: ' + r.id)
    pending.set(path, out)
  }
  for (const [path, out] of pending) {
    const tmp = path + '.' + process.pid
    writeFileSync(tmp, out, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, path)
  }
  return { corrected: pending.size, alreadyCorrected: records.length - pending.size }
}
