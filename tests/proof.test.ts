import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempDisposableSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { article, digest, formatPost, inspect, parsePost } from '../src/content.ts'
import { proofDraft, proofReviews, type Proof } from '../src/proof.ts'

const url = 'https://example.org/image.png'
const meta = article.parse({
  version: 1, id: 'frontend-30-01', slug: 'example', title: 'Example', summary: 'Example',
  status: 'draft', rights: 'pending', media: 'pending', publishedAt: '2020-01-01',
  series: { key: 'frontend-30', label: '01', order: 1 },
  sources: [
    { platform: 'medium', sourceId: 'abc', url: 'https://medium.com/p/abc', title: 'Test', publishedAt: '2020-01-01' },
    { platform: 'ithome', sourceId: '80000000', url: 'https://ithelp.ithome.com.tw/articles/80000000', title: 'Test', publishedAt: '2020-01-01' },
  ],
})
const before = formatPost({ meta, body: '![old](' + url + ')\n\n: A [credit](https://example.org/)' })
const after = before.replace('![old]', '![左右兩欄分別是 A 和 B。]')
const review: Proof = {
  id: meta.id, before: digest(before), after: digest(after),
  images: [{
    url, sha256: digest('bytes'), originalAlt: 'old', alt: '左右兩欄分別是 A 和 B。',
    kind: '圖解', action: '核對原稿', review: '測試記錄',
  }],
}

test('proof edits can be replayed and reversed without changing attribution or clearance', () => {
  assert.equal(proofDraft(before, review), after)
  assert.equal(proofDraft(after, review, true), before)
  assert.deepEqual(parsePost(after).meta, meta)
  assert.deepEqual(inspect(parsePost(after).body).links, ['https://example.org/'])
})

test('proof edits fail on a stale draft, a substituted image or a different rights state', () => {
  assert.throws(() => proofDraft(after + 'changed', review, true))
  assert.throws(() => proofDraft(before, {
    ...review, images: [{ ...review.images[0], url: url + '?different' }],
  }))
  const changed = before.replace('rights: pending', 'rights: cleared')
  assert.throws(() => proofDraft(changed, { ...review, before: digest(changed) }), /draft/)
  assert.throws(() => proofDraft(before, { ...review, after: digest('wrong') }), /Unexpected/)
})

test('missing local reviews stay text-only and partial or duplicate manifests fail closed', () => {
  const dir = mkdtempDisposableSync(join(tmpdir(), 'blog-proof-'))
  try {
    const path = join(dir.path, 'proof-reviews.v1.json')
    assert.deepEqual(proofReviews(dir.path), [])
    writeFileSync(path, JSON.stringify({ scope: 'local-only', posts: [review] }))
    assert.throws(() => proofReviews(dir.path))
    writeFileSync(path, JSON.stringify({ scope: 'local-only', posts: Array(31).fill(review) }))
    assert.throws(() => proofReviews(dir.path), /duplicate/)
  } finally {
    dir.remove()
  }
})
