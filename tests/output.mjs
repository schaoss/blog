import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import domino from '@mixmark-io/domino'
import { digest, inspect, parser } from '../src/content.ts'
import { figureCaptions } from '../src/figures.ts'
import { commentsEnabled } from '../src/address.ts'
import { legacyLinks } from '../src/legacy-links.ts'

// Run after both builds. Keep article text and preview data out of CI diagnostics.
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const { search, assets, posts } = JSON.parse(read('.cache/catalog.json'))
const expected = search.map(({ slug, title, publishedAt, summary, topics, text }) => ({
  title,
  url: '/posts/' + slug + '/',
  publishedAt,
  text: [summary, ...topics, text].join('\n').trimEnd(),
}))
const index = JSON.parse(read('dist/search.json')).map(item => ({ ...item, text: item.text.trimEnd() }))
assert.ok(isDeepStrictEqual(index, expected), 'Unexpected search content')
for (const file of ['rss.xml', 'sitemap.xml', 'robots.txt', '_headers']) {
  assert.ok(read('dist/' + file) === read('.cache/' + file), 'Unexpected ' + file)
}

const files = readdirSync(new URL('../dist/', import.meta.url), { recursive: true })
const actual = files
  .map(path => path.split(sep).join('/'))
  .filter(path => path.startsWith('media/') || path.startsWith('posts/'))
const allowed = [
  ...assets.map(name => 'media/' + name),
  ...search.flatMap(({ slug }) => ['posts/' + slug, 'posts/' + slug + '/index.html']),
]
assert.ok(isDeepStrictEqual(actual.sort(), allowed.sort()), 'Unexpected post or media files')
// Verify the reader sees every approved image before running JavaScript or playing a GIF.
const posters = new Set()
const relink = legacyLinks(posts.map(p => p.meta))
const directory = domino.createDocument(read('dist/series/index.html'))
let references = 0
for (const { meta, body } of posts) {
  const doc = domino.createDocument(read('dist/posts/' + meta.slug + '/index.html'))
  assert.ok(relink(body, meta) === body, 'Old cross-post link: ' + meta.id)
  for (const a of doc.querySelectorAll('.prose a[href]')) {
    const url = new URL(a.getAttribute('href'), 'https://blog.garyc.fyi')
    assert.doesNotMatch(url.hostname, /(^|\.)like\.co$/)
  }
  if (meta.series) assert.ok(directory.getElementById(meta.series.key), 'Missing series anchor')
  const discussion = doc.querySelector('#discussion')
  assert.equal(Boolean(discussion), commentsEnabled)
  if (commentsEnabled) {
    assert.equal(discussion.getAttribute('data-path'), '/posts/' + meta.slug + '/')
    assert.equal(discussion.getAttribute('data-site'), 'https://blog.garyc.fyi')
    assert.ok(doc.querySelector('link[href="/assets/comments.css"]'))
    assert.equal(doc.querySelector('script[src*="turnstile"]'), null)
  }
  const expectedImages = inspect(body).images
  const rendered = Array.from(doc.querySelectorAll('.prose img'))
  assert.equal(rendered.length, expectedImages.length, 'Missing article image: ' + meta.id)
  assert.equal(doc.querySelectorAll('.prose figcaption').length, figureCaptions(parser.parse(body).children).length)
  assert.equal(doc.querySelector('.prose .omitted'), null)
  for (const [i, node] of rendered.entries()) {
    const { url, alt } = expectedImages[i]
    const src = node.getAttribute('src')
    assert.ok(alt && node.getAttribute('alt') === alt, 'Unexpected alt text: ' + meta.id)
    if (url.endsWith('.gif')) {
      assert.equal(node.parentNode.getAttribute('data-src'), url)
      assert.match(src, /^\/assets\/still-[0-9a-f]{64}\.webp$/)
      const bytes = readFileSync(new URL('../dist' + src, import.meta.url))
      assert.equal(src, '/assets/still-' + digest(bytes) + '.webp')
      posters.add(src.slice(1))
    } else {
      assert.equal(src, url)
    }
    references++
  }
}
const generated = files.map(path => path.split(sep).join('/')).filter(path => path.startsWith('assets/still-'))
assert.deepEqual(generated.sort(), [...posters].sort(), 'Unexpected animation posters')
console.log({ references, posters: posters.size })
console.log({ published: search.length, media: assets.length })
