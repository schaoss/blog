import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import domino from '@mixmark-io/domino'

const origin = 'http://127.0.0.1:4329'
const load = async (path) => {
  const res = await fetch(new URL(path, origin), { redirect: 'error' })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.match(res.headers.get('x-robots-tag'), /noindex/)
  return res
}
const rows = JSON.parse(readFileSync('../blog-private/inventory.json', 'utf8')).rows
const index = await (await load('/search.json')).json()
assert.equal(index.length, 31)
assert.equal(new Set(index.map((entry) => entry.url)).size, 31)
let images = 0, captions = 0
for (const entry of index) {
  assert.match(entry.url, /^\/posts\/frontend-30-(?:\d\d|summary)\/$/)
  const row = rows.find((r) => entry.url === '/posts/' + r.id + '/')
  const doc = domino.createDocument(await (await load(entry.url)).text())
  const labels = Array.from(doc.querySelectorAll('.prose figure > figcaption'))
  const omitted = doc.querySelectorAll('.prose .omitted')
  assert.equal(omitted.length, row.images.length)
  assert.equal(doc.querySelector('.prose img, [data-src], link[rel=canonical], script[type="application/ld+json"]'), null)
  assert.deepEqual(
    labels.map((node) => node.textContent.replace(/\s+/gu, ' ').trim()),
    row.images.map((image) => image.caption).filter(Boolean),
  )
  images += omitted.length
  captions += labels.length
}
assert.deepEqual([images, captions], [84, 13])
const manifest = JSON.parse(readFileSync('../blog-private/media/manifest.json', 'utf8'))
for (const path of ['/rss.xml', '/sitemap.xml', '/media/' + manifest[0].file, '/posts/web-audio-01/'])
  assert.equal((await fetch(origin + path)).status, 404)
console.log({ proofs: index.length, captions, omitted: images })
