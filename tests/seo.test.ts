import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSeo, websiteScript, type SeoPost } from '../src/seo.ts'

const siteName = 'Gary 的部落格'
const post: SeoPost = {
  id: 'sample-id',
  slug: 'example-slug',
  title: '測試文章 Part.3',
  summary: '測試摘要。',
  publishedAt: '2018-11-08',
  topics: ['Web Audio', 'JavaScript'],
  status: 'published',
  rights: 'cleared',
  media: 'cleared',
}

test('home site name stays independent of its host and cannot terminate a script', () => {
  const name = 'Brand </script> & 名稱'
  const script = websiteScript(name)
  assert.doesNotMatch(script, /[<>&]/)
  assert.equal(JSON.parse(script).name, name)
  assert.equal(JSON.parse(script).url, 'https://blog.garyc.fyi/')
})

test('page metadata, structured data and feeds identify the same article', () => {
  const { pages, rss, sitemap, robots } = buildSeo([post], siteName)
  const page = pages[0]!
  const canonical = 'https://blog.garyc.fyi/posts/example-slug/'
  assert.equal(page.canonical, canonical)
  assert.equal(page.meta.author, 'Gary Chu')
  assert.equal(page.meta.lang, 'zh-Hant-TW')
  assert.equal(page.og['og:url'], canonical)
  assert.equal(page.og['og:site_name'], siteName)
  assert.equal(page.jsonLd['@type'], 'BlogPosting')
  assert.equal(page.jsonLd.url, canonical)
  assert.equal(page.jsonLd.datePublished, '2018-11-08')
  assert.ok(!('dateModified' in page.jsonLd))
  assert.ok(sitemap.includes('<loc>' + canonical + '</loc><lastmod>2018-11-08</lastmod>'))
  assert.ok(rss.includes('<link>' + canonical + '</link>'))
  assert.ok(rss.includes('<pubDate>Wed, 07 Nov 2018 16:00:00 GMT</pubDate>'))
  assert.ok(robots.includes('Sitemap: https://blog.garyc.fyi/sitemap.xml'))
})

test('revisions and slug changes preserve RSS identity and publication order', () => {
  const revised = { ...post, slug: 'renamed', updatedAt: '2024-02-29' }
  const newer = { ...post, id: 'another', slug: 'another', publishedAt: '2021-05-12' }
  const input = Object.freeze([revised, newer])
  const { pages, sitemap, rss } = buildSeo(input, siteName)
  assert.equal(pages[0]!.jsonLd.dateModified, '2024-02-29')
  assert.ok(sitemap.includes('/posts/renamed/</loc><lastmod>2024-02-29</lastmod>'))
  const guid = '<guid isPermaLink="false">sample-id</guid>'
  assert.ok(buildSeo([post], siteName).rss.includes(guid))
  assert.ok(rss.includes(guid))
  assert.match(rss, /<guid isPermaLink="false">another<\/guid>[\s\S]*sample-id/)
})

test('preserves plain text without injecting markup in XML or inline JSON-LD', () => {
  const attack = '</script><img src=x onerror="alert(1)"> & 🎵\u2028\u2029'
  const input = { ...post, id: 'a&b', title: attack, summary: attack, topics: [attack] }
  const { pages, rss } = buildSeo([input], "Gary's <blog>")
  assert.ok(rss.includes('Gary&apos;s &lt;blog&gt;'))
  assert.ok(rss.includes('a&amp;b'))
  assert.ok(rss.includes('<title>&lt;/script&gt;&lt;img'))
  assert.ok(rss.includes('<description>&amp;lt;/script&amp;gt;&amp;lt;img'))
  assert.doesNotMatch(rss, /<\/script>|<img/)
  const page = pages[0]!
  assert.doesNotMatch(page.jsonLdScript, /[<>&\u2028\u2029]/)
  assert.deepEqual(JSON.parse(page.jsonLdScript), page.jsonLd)
  assert.equal(page.jsonLd.headline, attack)
})

test('rejects the whole batch if any article fails the publication gate', () => {
  const safe = { ...post, id: 'safe', slug: 'safe' }
  for (const invalid of [{ status: 'draft' }, { rights: 'pending' }, { media: 'pending' }] as const) {
    assert.throws(() => buildSeo([safe, { ...post, ...invalid }], siteName), /cleared/)
  }
})

test('rejects malformed, impossible or reversed calendar dates', () => {
  for (const publishedAt of ['2023-02-29', '2024-02-31', '2020-13-01', '2024-1-1', '2020-01-01Z']) {
    assert.throws(() => buildSeo([{ ...post, publishedAt }], siteName), /publishedAt/)
  }
  for (const updatedAt of ['2018-11-07', '2024-02-30', '']) {
    assert.throws(() => buildSeo([{ ...post, updatedAt }], siteName), /updatedAt/)
  }
})

test('rejects unsafe paths, invalid XML characters and duplicate identities', () => {
  for (const slug of ['', '../escape', 'a%2fb', 'a?b', 'a#b', 'a</loc>', 'x/y']) {
    assert.throws(() => buildSeo([{ ...post, slug }], siteName), /slug/)
  }
  for (const title of [' ', '\u0000', '\ud800', '\uffff']) {
    assert.throws(() => buildSeo([{ ...post, title }], siteName), /title/)
  }
  assert.throws(() => buildSeo([post, { ...post, slug: 'two' }], siteName), /Duplicate/)
  assert.throws(() => buildSeo([post, { ...post, id: 'two' }], siteName), /Duplicate/)
})

test('empty input does not invent article URLs or publication dates', () => {
  const { pages, rss, sitemap } = buildSeo([], siteName)
  assert.deepEqual(pages, [])
  assert.match(rss, /<channel>[\s\S]*<\/channel>/)
  assert.doesNotMatch(rss, /<item>|<pubDate>/)
  assert.match(sitemap, /<urlset [^>]*>\s*<\/urlset>/)
})
