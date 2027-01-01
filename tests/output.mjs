import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { sep } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

// Run after both builds. Keep article text and preview data out of CI diagnostics.
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const { search, assets } = JSON.parse(read('.cache/catalog.json'))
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
console.log({ published: search.length, media: assets.length })
