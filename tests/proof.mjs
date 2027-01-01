import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import domino from '@mixmark-io/domino'
import { proofReviews } from '../src/proof.ts'
import { digest } from '../src/content.ts'

const origin = 'http://127.0.0.1:4329'
const load = async (path) => {
  const res = await fetch(new URL(path, origin), { redirect: 'error' })
  assert.equal(res.status, 200)
  assert.match(res.headers.get('cache-control'), /no-store/)
  assert.match(res.headers.get('x-robots-tag'), /noindex/)
  return res
}
const rows = JSON.parse(readFileSync('../blog-private/inventory.json', 'utf8')).rows
const manifest = JSON.parse(readFileSync('../blog-private/media/manifest.json', 'utf8'))
const reviews = proofReviews('../blog-private')
const served = new Set()
const index = await (await load('/search.json')).json()
assert.equal(index.length, 31)
assert.equal(new Set(index.map((entry) => entry.url)).size, 31)
let images = 0, captions = 0
for (const entry of index) {
  assert.match(entry.url, /^\/posts\/frontend-30-(?:\d\d|summary)\/$/)
  const row = rows.find((r) => entry.url === '/posts/' + r.id + '/')
  const doc = domino.createDocument(await (await load(entry.url)).text())
  for (const link of doc.querySelectorAll('.prose a[href]')) {
    const href = link.getAttribute('href')
    const url = new URL(href, origin + entry.url)
    assert.doesNotMatch(url.hostname, /(^|\.)like\.co$/)
    if (url.origin === origin && url.pathname.startsWith('/posts/'))
      assert.ok(index.some(other => other.url === url.pathname), 'Missing proof destination')
  }
  const labels = Array.from(doc.querySelectorAll('.prose figure > figcaption'))
  const omitted = doc.querySelectorAll('.prose .omitted')
  assert.equal(doc.querySelector('link[rel=canonical], script[type="application/ld+json"]'), null)
  const nodes = Array.from(doc.querySelectorAll('.prose img, .prose [data-src]'))
  if (!reviews.length) {
    assert.equal(omitted.length, row.images.length)
    assert.equal(nodes.length, 0)
  } else {
    const record = reviews.find((r) => r.id === row.id)
    assert.equal(omitted.length, 0)
    assert.equal(nodes.length, row.images.length)
    for (const [i, node] of nodes.entries()) {
      const reviewed = record.images[i]
      const file = manifest.find((entry) => entry.url === row.images[i].url)
      const path = node.getAttribute('src') || node.getAttribute('data-src')
      assert.equal(path, '/media/' + file.file)
      assert.equal(node.getAttribute('alt') || node.getAttribute('data-description'), reviewed.alt)
      assert.equal(reviewed.sha256, file.sha256)
      assert.equal(digest(Buffer.from(await (await load(path)).arrayBuffer())), reviewed.sha256)
      served.add(path)
    }
  }
  assert.deepEqual(
    labels.map((node) => node.textContent.replace(/\s+/gu, ' ').trim()),
    row.images.map((image) => image.caption).filter(Boolean),
  )
  images += omitted.length + nodes.length
  captions += labels.length
}
assert.deepEqual([images, captions], [84, 13])
assert.equal(served.size, reviews.length ? 84 : 0)
const excluded = manifest.map((entry) => '/media/' + entry.file).filter((path) => !served.has(path))
for (const path of ['/rss.xml', '/sitemap.xml', '/media/manifest.json', '/proof-reviews.v1.json',
  '/posts/web-audio-01/', ...excluded])
  assert.equal((await fetch(origin + path)).status, 404)
console.log({ proofs: index.length, captions, served: served.size, omitted: images - served.size, excluded: excluded.length })
