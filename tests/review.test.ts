import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { article, digest, formatPost, inspect, parsePost } from '../src/content.ts'
import { applyReviews, replayReviews, reviewPost, type Review } from '../src/review.ts'
import { markdown, type Media } from '../src/site/markdown.ts'

const meta = article.parse({
  id: 'example',
  slug: 'example',
  version: 1,
  title: '標題',
  summary: '原摘要',
  publishedAt: '2020-02-02',
  status: 'draft',
  media: 'pending',
  rights: 'pending',
})
const source = 'https://example.org/sample.png'
const body =
  `[![原圖](${source})](https://example.org/)

![另一張](${source})

` + '```js\nconst img = "![字串](data:)"\n```'
const note: Review = {
  id: meta.id,
  summary: '新摘要',
  content: '待查',
  images: [
    { alt: '圖中的 A & B，[範例] 與 * 符號。', kind: 'diagram', review: '查出處' },
    { alt: '對照組', kind: 'photo', review: '待確認', hold: true },
  ],
}
test('reviews replace only intended descriptions, including linked images and duplicate URLs', () => {
  const result = parsePost(reviewPost(formatPost({ meta, body }), note))
  assert.deepEqual(result.meta, { ...meta, summary: note.summary })
  const after = inspect(result.body)
  assert.deepEqual(
    after.images.map((i) => i.alt),
    note.images.map((i) => i.alt),
  )
  assert.deepEqual(after.code, inspect(body).code)
  assert.deepEqual(after.links, inspect(body).links)
  assert.throws(() => reviewPost(formatPost({ meta, body }), { ...note, images: [] }), /count/)
  const book = { ...meta, id: 'frontend-30-00' }
  assert.throws(() => reviewPost(formatPost({ meta: book, body }), { ...note, id: book.id }), /scope/)
})

test('preflight, retry and replay preserve local edits throughout the 44-post batch', () => {
  const dir = mkdtempSync(join(tmpdir(), 'blog-review-'))
  mkdirSync(join(dir, 'posts'))
  const files = new Map<string, string>()
  const notes = Array.from({ length: 44 }, (_, i) => ({ ...note, id: 'entry-' + i }))
  const rows = notes.map(({ id }) => {
    const raw = formatPost({ meta: { ...meta, id, slug: id }, body })
    const file = 'posts/' + id + '.md'
    files.set(file, raw)
    writeFileSync(join(dir, file), raw)
    return { id, draftHash: digest(raw), images: inspect(body).images }
  })
  writeFileSync(join(dir, 'inventory.json'), JSON.stringify({ rows }))
  for (const [group, items] of Object.entries({
    medium: notes.slice(0, 13),
    'audio-a': notes.slice(13, 29),
    'audio-b': notes.slice(29),
  }))
    writeFileSync(join(dir, 'review-' + group + '.json'), JSON.stringify(items))
  const last = 'posts/entry-43.md'
  const first = 'posts/entry-0.md'
  writeFileSync(join(dir, last), 'edited')
  assert.throws(() => applyReviews(dir), /Preserved/)
  assert.equal(readFileSync(join(dir, first), 'utf8'), files.get(first))
  writeFileSync(join(dir, last), files.get(last)!)
  assert.equal(applyReviews(dir).changed, 44)
  assert.equal(applyReviews(dir).changed, 0)
  writeFileSync(join(dir, first), files.get(first)!)
  assert.equal(applyReviews(dir).changed, 1)
  replayReviews(files, dir)
  for (const [file, raw] of files) assert.equal(raw, readFileSync(join(dir, file), 'utf8'))
  writeFileSync(join(dir, last), 'personal changes')
  assert.throws(() => applyReviews(dir), /Preserved/)
  assert.equal(readFileSync(join(dir, last), 'utf8'), 'personal changes')
})

test('rendering only emits safe, mapped media and escapes code, descriptions and titles', () => {
  const path = '/media/' + '1'.repeat(64) + '.jpg'
  const mapping: Media = new Map([[source, { src: path, width: 640, height: 360 }]])
  const md = '## A & B\n\n!["<" & ">"](' + source + ')\n\n```html\n<script>0</script>\n```'
  const { html, headings } = markdown(md, mapping, new Map())
  assert.equal(headings[0].label, 'A & B')
  assert.match(html, /width="640" height="360"/)
  assert.ok(html.includes(path) && !html.includes('example.org'))
  assert.ok(html.includes('&lt;script&gt;') && !html.includes('<script>'))
  assert.match(html, /alt="&quot;&lt;&quot; &amp; &quot;&gt;&quot;"/)
  assert.throws(() => markdown('[bad](javascript:alert)', mapping, new Map()))
  assert.throws(() => markdown('<script>bad</script>', mapping, new Map()))
  assert.throws(() => markdown(md, new Map(), new Map()))
  mapping.set(source, null)
  const held = markdown(md, mapping, new Map()).html
  assert.ok(held.includes('omitted') && !held.includes('<img') && !held.includes(source))
  mapping.set(source, { src: path.replace('jpg', 'gif'), width: 1, height: 1 })
  const still = markdown(md, mapping, new Map()).html
  assert.ok(still.includes('data-src') && !still.includes('<img'))
  const poster = '/assets/still-' + 'b'.repeat(64) + '.webp'
  const gif = path.replace('jpg', 'gif')
  mapping.set(source, { src: gif, width: 640, height: 360, poster })
  const preview = markdown(md, mapping, new Map()).html
  assert.ok(preview.includes('<img ') && preview.includes('src="' + poster + '"'))
  assert.ok(preview.includes('data-src="' + gif + '"') && !preview.includes(' src="' + gif + '"'))
  mapping.set(source, { src: gif, width: 640, height: 360, poster: 'https://example.org/frame.png' })
  assert.throws(() => markdown(md, mapping, new Map()), /Invalid animation poster/)
})

test('captions keep markup and attribution separate from alt text and adjacent prose', () => {
  const src = '/media/' + 'a'.repeat(64) + '.jpg'
  const media: Media = new Map([[source, { src, width: 12, height: 9 }]])
  const image = '![無障礙描述](' + source + ')'
  const body = [
    '[' + image + '](https://example.com/)',
    ': *圖說*與[來源](https://example.org/) & 說明',
    image,
    '普通段落',
    '句中的' + image + '維持行內。',
    ': 其它段落',
  ].join('\n\n')
  const { html } = markdown(body, media, new Map())
  assert.equal(html.match(/<figure>/g)?.length, 2)
  assert.equal(html.match(/<figcaption>/g)?.length, 1)
  assert.match(html, /alt="無障礙描述"><\/a><figcaption><em>圖說<\/em>與<a href="https:\/\/example.org\//)
  assert.match(html, /&amp; 說明<\/figcaption><\/figure>/)
  assert.match(html, /<\/figure><p>普通段落<\/p><p>句中的<img /)
  assert.ok(html.endsWith('<p>: 其它段落</p>'))
  assert.ok(inspect(body).paragraphs.includes('圖說與來源 & 說明'))
  assert.throws(() => markdown(image + '\n\n: [bad](javascript:alert)', media, new Map()))
  media.set(source, null)
  const held = markdown(body, media, new Map()).html
  assert.ok(!held.includes(src) && held.includes('<figcaption>'))
})

test('in-article links target matching local articles and the archival biography stays out of the outline', () => {
  const md = '### 第一段\n\n[下一篇](https://example.org/)\n\n> ### 筆者\n>\n> ## Gary\n>\n> 自介'
  const page = markdown(md, new Map(), new Map([['https://example.org/', '/posts/next/']]))
  assert.equal(page.headings.length, 1)
  assert.match(page.html, /href="\/posts\/next\/"/)
  assert.match(page.html, /自介/)
})
