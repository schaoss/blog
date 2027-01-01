import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, realpathSync, mkdirSync, writeFileSync, readFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  article,
  assertUnique,
  digest,
  formatPost,
  inspect,
  parsePost,
  type Article,
} from '../src/content.ts'
import { entries, lookup } from '../src/catalog.ts'
import { readRelease, release } from '../src/release.ts'
import { variants, imageType } from '../src/media.ts'
import { saveArchive } from '../src/archive.ts'
import { convertAudio, convertMedium } from '../src/convert.ts'
import { legacyLinks } from '../src/legacy-links.ts'

const base = article.parse({
  version: 1,
  id: 'example',
  slug: 'example',
  title: '示例',
  summary: '摘要',
  publishedAt: '2021-01-01',
  status: 'published',
  rights: 'cleared',
  media: 'cleared',
})
const render = (meta: Article = base, body = '正文') => formatPost({ meta, body })
const settings = { siteName: 'Gary', frontendReprintConfirmed: false }
const docs = (meta: Article = base, body = '正文') => new Map([[meta.id, render(meta, body)]])
const approvals = (files: Map<string, string>) => ({
  ...settings,
  approved: Array.from(files, ([id, raw]) => ({ id, sha256: digest(raw) })),
})
function check(meta: Article, body?: string) {
  const drafts = docs(meta, body)
  return release(approvals(drafts), drafts, '2025-01-02')
}
function audio(label: string): Article {
  const { series, source } = lookup('web-audio', label)
  const id = 'lesson-' + label
  return {
    ...base,
    id,
    slug: id,
    publishedAt: source.publishedAt,
    series,
    sources: [source],
    projectIds: ['web-audio'],
  }
}

// Only the proof series needs a fixture in a clean checkout.
if (!entries.some((entry) => entry.series === 'frontend-30')) {
  const series = 'frontend-30'
  for (let i = 0; i <= 30; i++) {
    const label = i === 30 ? '彙整' : i + 1
    entries.push({
      series,
      order: i + 1,
      label: String(label).padStart(2, '0'),
      title: 'Example ' + i,
      publishedAt: '2019-01-' + String(Math.min(30, i + 1)).padStart(2, '0'),
      sourceId: String(80000000 + entries.length),
    })
  }
}

test('catalog is unique, includes 00 and summary, and preserves final same-day posts', () => {
  assert.equal(entries.length, 62)
  assert.equal(new Set(entries.map((e) => e.sourceId)).size, 62)
  for (const k of ['frontend-30', 'web-audio'] as const) {
    const items = entries.filter((e) => e.series === k)
    assert.deepEqual(
      items.map((i) => i.order),
      Array.from({ length: 31 }, (_, i) => i + 1),
    )
    assert.equal(items[29].publishedAt, items[30].publishedAt)
  }
  assert.equal(lookup('web-audio', '00').series.order, 1)
  assert.equal(lookup('frontend-30', '彙整').series.order, 31)
})

test('a promotion must match exactly, and trailing text and attribution survive', () => {
  const config = {
    independent: {}, projectMap: {},
    cover: 'sample-cover', book: 'A purchase B', offer: 'https://example.org/offer',
  }
  const ref = lookup('frontend-30', '01').source
  const ad =
    '<section><figure class="graf"><img data-image-id="sample-cover"></figure>' +
    '<p class="graf">A </p><p class="graf"><a href="https://example.org/offer">purchase</a> </p>' +
    '<p class="graf"><a href="https://example.org/offer">B</a>Node.js</p></section>'
  const html =
    '<section class="e-content"><h3 class="graf--title">前端三十｜01. Example</h3>' +
    '<p>正文 <code><a href="https://example.com/">術語</a></code></p><pre><code>if (a &lt; b)<br>  return 1</code></pre>' +
    '<figure><img src="https://example.com/p.png"><figcaption><em>圖說</em>與<a href="https://example.org/">署名</a></figcaption></figure>' +
    ad +
    '<blockquote>本文同步發表於 2020 IT 邦幫忙鐵人賽</blockquote>' +
    '<div class="graf--mixtapeEmbed"><a href="' + ref.url + '">原文</a></div>' +
    '</section><a href="https://medium.com/p/abcd"><time class="dt-published" datetime="2020-08-22T17:00:00.000Z"></time></a>'
  const convert = (s: string) => convertMedium(s, config)!
  const x = convert(html)
  const button = '<iframe src="https://button.like.co/in/embed/gary_chu/button/"></iframe>'
  assert.equal(convert(html.replace(ad, button + ad)).body, x.body)
  assert.throws(() => convert(html.replace(ad, '<iframe src="https://example.org/"></iframe>' + ad)), /Unknown embed/)
  assert.equal(x.meta.publishedAt, ref.publishedAt)
  assert.equal(x.meta.sources[1].publishedAt, '2020-08-23')
  assert.ok(x.body.includes(': *圖說*與[署名](https://example.org/)'))
  assert.match(x.body, /Node\.js/)
  assert.doesNotMatch(x.body, /purchase|sample-cover|offer/)
  assert.deepEqual(inspect(x.body).code, ['if (a < b)\n  return 1'])
  assert.ok(inspect(x.body).links.includes('https://example.com/'))
  for (const replacement of ['', ad + ad, ad.replace('Node.js', '還有正文')])
    assert.throws(() => convert(html.replace(ad, replacement)), /promotion/)
  assert.throws(() => convert(html.replace(ref.url, 'https://example.org/')), /cross-reference/)
  assert.equal(convertMedium('<section class="e-content">短回覆</section>'), null)
})

test('audio source code stays inert, demo parameters survive, unknown embed is rejected', () => {
  const params = '?bpm=100&d=abcd&l=0123'
  const raw =
    '# 標題\n\n這是測試用的文章第一段文字。\n\n```htmlmixed=13\n<script>foo()</script>\n```\n\n[作品](https://schaoss.github.io/web-audio/#/sequencer' +
    params +
    ')'
  const x = convertAudio(raw, '23')
  assert.equal(x.meta.demos[0].url, 'https://webaudio.garyc.fyi/sequencer/' + params)
  assert.equal(x.meta.series!.order, 24)
  assert.match(x.body, /html lineStart=13/)
  assert.deepEqual(inspect(x.body).code, inspect(raw).code)
  assert.deepEqual(inspect(x.body).errors, [])
  assert.throws(
    () =>
      convertMedium(
        '<section class="e-content"><h3 class="graf--title">標題</h3><iframe src="https://example.com"></iframe></section><a href="https://medium.com/p/ab12"><time class="dt-published" datetime="2020-04-08T00:00:00.000Z"></time></a>',
        { independent: { ab12: ['example'] }, projectMap: {} },
      ),
    /embed/,
  )
})

test('reject invalid dates, unknown fields, duplicate keys and conflicting provenance', () => {
  assert.throws(() => render({ ...base, publishedAt: '2021-02-29' }))
  assert.throws(() => parsePost(render().replace('version: 1', 'version: 1\nversion: 1')))
  assert.throws(() => parsePost(render().replace('version: 1', 'version: 1\nsecret: test')))
  assert.throws(() => parsePost(render(base, '9789864347452')))
  const a = audio('23'),
    b = audio('22')
  assert.throws(() => assertUnique([a, { ...b, slug: a.slug }]), /Duplicate/)
  assert.throws(() => assertUnique([a, { ...b, sources: a.sources }]), /Duplicate/)
  assert.throws(() => assertUnique([a, { ...b, series: a.series }]), /Duplicate/)
  assert.throws(() => check({ ...b, series: a.series }), /catalog/)
})

test('unlisted drafts are absent everywhere, including navigation, works and RSS after withdrawal', () => {
  const first = audio('02'),
    last = audio('04'),
    hidden = { ...audio('03'), status: 'draft' as const }
  const files = new Map([...docs(last), ...docs(first)])
  const approval = approvals(files)
  files.set(hidden.id, render(hidden, 'secret-draft'))
  const bundle = release(approval, files)
  assert.doesNotMatch(JSON.stringify(bundle), /secret-draft|lesson-03/)
  assert.deepEqual(
    bundle.catalog.collections[0].items.map((m) => m.id),
    [first.id, last.id],
  )
  assert.equal(bundle.catalog.collections[0].items[0].next, last.slug)
  assert.equal(bundle.catalog.works[0].postIds.length, 2)
  assert.equal(bundle.catalog.search.length, 2)
  const removed = release({ ...settings, approved: [] }, files)
  assert.doesNotMatch(JSON.stringify(removed), /lesson-|secret-draft|webaudio/)
  assert.deepEqual(removed.catalog.collections, [])
})

test('reviewed repairs only change exact links, preserving labels, images and code', () => {
  const fix = legacyLinks([], new Map([
    ['https://old.example/page', 'https://new.example/guide#part'],
    ['https://old.example/retired', null],
  ]))
  const image = '![圖說](../media/example.png)'
  const unsafe = '[**原名稱**](https://old.example/retired)'
  const untouched = '[原名稱](https://old.example/page?ref=1) `' + unsafe + '`'
  assert.equal(fix(unsafe, base), '**原名稱**')
  assert.equal(fix(untouched, base), untouched)
  assert.equal(fix('[' + image + '](https://old.example/page "出處")', base),
    '[' + image + '](https://new.example/guide#part "出處")')
})

test('source IDs relink citations without touching code, unrelated hosts, credits or private targets', () => {
  const post = audio('01')
  const remote = post.sources[0].url
  const proof = (label: string, id: string) => ({
    ...base, slug: 'sample-' + label, series: lookup('frontend-30', label).series,
    sources: [lookup('frontend-30', label).source, {
      ...post.sources[0], platform: 'medium' as const, url: 'https://medium.com/p/' + id, sourceId: id,
    }],
  })
  const two = proof('02', 'a23456789abc')
  const three = proof('03', 'b23456789abc')
  const twenty = proof('20', 'c23456789abc')
  const cache = proof('23', 'd23456789abc')
  const fix = legacyLinks([base, post, two, three, twenty, cache])
  const link = '[課程](' + remote + ')'
  assert.equal(fix(link, base), '[課程](/posts/lesson-01/)')
  assert.equal(fix(link, post), link)
  assert.equal(fix(link, two), '[課程](https://blog.garyc.fyi/posts/lesson-01/)')
  const keep = ['`' + link + '`', '~~~\n' + link + '\n~~~', '[來源](' + remote + '#section)',
    '[其他](https://example.org/p/a23456789abc)', '[未公開](' + two.sources[1].url + ')'].join('\n\n')
  assert.equal(fix(keep, base), keep)
  const tracked = 'https://medium.com/schaoss-blog/old-a23456789abc?source=old'
  const pair = '[03. [CSS] Reflow](' + tracked + ') [另篇](' + tracked + ' "' + tracked + '")'
  const expected = '[03. [CSS] Reflow](/posts/sample-03/) [另篇](/posts/sample-02/)'
  assert.equal(fix(pair, twenty), expected)
  assert.equal(fix(expected, twenty), expected)
  assert.equal(fix('[先前](' + cache.sources[0].url + ')', cache), '[先前](/posts/sample-20/)')
})

test('series links require an anchor in the released collection', () => {
  const url = 'https://blog.garyc.fyi/series/#web-audio'
  assert.throws(() => check(base, '[課程](' + url + ')'), /Unknown local destination/)
  assert.doesNotThrow(() => check(audio('01'), '[課程](' + url + ')'))
  assert.throws(() => check(audio('01'), '[其他](/series/#other)'), /Unknown local destination/)
})

test('revision invalidates approval and flags cannot be bypassed by listing', () => {
  const files = docs()
  const approval = approvals(files)
  assert.throws(() => release(approval, docs(base, 'edited')), /hash mismatch/)
  assert.throws(() => release(approval, new Map()), /hash mismatch/)
  for (const flags of [{ status: 'draft' }, { rights: 'pending' }, { media: 'pending' }] as const)
    assert.throws(() => check({ ...base, ...flags }), /Not cleared/)
  assert.throws(() => check({ ...base, publishedAt: '2026-01-01' }), /Future date/)
  const { source, series } = lookup('frontend-30', '01')
  const m = {
    ...base,
    publishedAt: source.publishedAt,
    series,
    sources: [
      source,
      { ...source, platform: 'medium' as const, sourceId: 'abcd', url: 'https://medium.com/p/abcd' },
    ],
  }
  assert.throws(() => check(m), /agreement/)
  assert.equal(
    release({ ...approvals(docs(m)), frontendReprintConfirmed: true }, docs(m)).catalog.posts.length,
    1,
  )
})

test('block HTML, local traversal, protocol-relative URLs, active schemes and unreviewed embeds', () => {
  for (const body of [
    '<img src=x>',
    '[x](javascript:alert%281%29)',
    '[x](//example.org)',
    '[x](data:text/html,abc)',
    '[x](https://user:pass@example.org)',
    '[x](/posts/missing/)',
    '![x](https://example.com/x.png)',
    '![](/media/' + 'a'.repeat(64) + '.jpg)',
    '[x](../private)',
    '[x](%2e%2e/foo)',
  ])
    assert.throws(() => check(base, body))
  assert.equal(check(base, '```html\n<script>alert(1)</script>\n```').catalog.posts.length, 1)
})

test('only allow known asset hosts and formats, with a bounded set of redirects', () => {
  assert.equal(variants('https://cdn-images-1.medium.com/max/800/0*abc').length, 3)
  for (const url of [
    'https://i.imgur.com/a.png?x=1',
    'https://i.imgur.com/../a.png',
    'https://cdn-images-1.medium.com/max/800/..',
    'https://img.youtube.com.evil.example/vi/abcdefghijk/0.jpg',
    'file:///etc/passwd',
    'https://127.0.0.1/a.jpg',
  ])
    assert.throws(() => variants(url))
  assert.throws(() => imageType(Buffer.from('<svg onload="test"/>')))
})

test('fresh local release requires exact media bytes and excludes unlisted files', () => {
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'blog-test-'))
  mkdirSync(join(dir, 'media'))
  mkdirSync(join(dir, 'posts'))
  const bytes = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64',
  )
  const file = digest(bytes) + '.png'
  const md = docs(base, '![描述](/media/' + file + ')')
  writeFileSync(join(dir, 'release.json'), JSON.stringify(approvals(md)))
  writeFileSync(join(dir, 'posts', 'example.md'), md.get(base.id)!)
  writeFileSync(join(dir, 'media', file), bytes)
  assert.deepEqual(readRelease(dir).catalog.assets, [file])
  writeFileSync(join(dir, 'media', file), Buffer.concat([bytes, bytes]))
  assert.throws(() => readRelease(dir), /Media hash/)
  writeFileSync(join(dir, 'posts', 'stray.md'), 'unapproved')
  assert.throws(() => readRelease(dir), /Unapproved/)
})

test('an interrupted or modified archive is never overwritten, symlinks are rejected', () => {
  const parent = mkdtempSync(join(realpathSync(tmpdir()), 'blog-replay-'))
  const dir = join(parent, 'archive')
  const files = new Map([
    ['posts/one.md', 'one'],
    ['.gitignore', '*\n'],
  ])
  assert.equal(saveArchive(files, dir), 'created')
  assert.equal(saveArchive(files, dir), 'unchanged')
  const path = join(dir, 'posts', 'one.md')
  writeFileSync(path, 'manual revision')
  assert.throws(() => saveArchive(files, dir), /Preserved/)
  assert.equal(readFileSync(path, 'utf8'), 'manual revision')
  const other = join(parent, 'interrupted')
  mkdirSync(other)
  mkdirSync(join(other, 'posts'))
  assert.throws(() => saveArchive(files, other), /Preserved/)
  const link = join(parent, 'linked')
  symlinkSync(dir, link)
  assert.throws(() => saveArchive(files, link), /Unsafe/)
})

test('new drafts are private and protected against collisions and path traversal', async () => {
  const { createDraft, review } = await import('../src/editor.ts')
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'blog-edit-'))
  mkdirSync(join(dir, 'posts'))
  const file = createDraft('test-post', '一篇新文章', dir)
  const state = review('test-post', dir)
  assert.equal(state.status, 'draft')
  assert.equal(state.unfinished, true)
  assert.equal(digest(readFileSync(file)), state.sha256)
  assert.throws(() => createDraft('test-post', '覆蓋', dir))
  assert.throws(() => createDraft('../test', '路徑', dir))
  assert.throws(() => check({ ...base, summary: '待補摘要' }), /Unfinished/)
})

test('errata replay preserves first publication, checks exact matches and cannot overwrite edits', async () => {
  const { applyCorrections, replay, revise } = await import('../src/errata.ts')
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'blog-correction-'))
  mkdirSync(join(dir, 'posts'))
  const raw = render({ ...base, status: 'draft' }, '原來寫成 A')
  const row = {
    id: base.id,
    date: '2026-01-01',
    before: digest(raw),
    changedCodeBlocks: 0,
    changes: [{ page: '1-1', note: 'Example', old: '寫成 A', replacement: '寫成 B' }],
  }
  const fixed = revise(raw, row)
  assert.equal(parsePost(fixed).meta.publishedAt, base.publishedAt)
  assert.equal(parsePost(fixed).meta.updatedAt, row.date)
  assert.match(parsePost(fixed).body, /寫成 B/)
  assert.throws(() => revise(raw, { ...row, changes: [{ ...row.changes[0], old: 'missing' }] }), /Ambiguous/)
  const repeated = raw + '寫成 A'
  assert.throws(() => revise(repeated, { ...row, before: digest(repeated) }), /Ambiguous/)
  writeFileSync(join(dir, 'errata.json'), JSON.stringify([{ ...row, after: digest(fixed) }]))
  const path = 'posts/example.md'
  const file = join(dir, path)
  writeFileSync(file, raw)
  assert.equal(applyCorrections(dir).corrected, 1)
  assert.equal(applyCorrections(dir).alreadyCorrected, 1)
  const files = new Map([[path, raw]])
  replay(files, dir)
  assert.equal(files.get(path), readFileSync(file, 'utf8'))
  writeFileSync(file, fixed + '手動修改')
  assert.throws(() => applyCorrections(dir), /changed/)
  assert.equal(readFileSync(file, 'utf8'), fixed + '手動修改')
})
