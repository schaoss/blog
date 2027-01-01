import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { article, digest, formatPost } from '../src/content.ts'
import { readLibrary } from '../src/site/library.ts'
import { readRelease } from '../src/release.ts'

const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
)
const name = digest(image) + '.png'
const src = '../media/' + name
const figure = '![說明](' + src + ')\n\n: 圖說'

function fixture() {
  const temp = mkdtempDisposableSync(join(realpathSync(tmpdir()), 'blog-library-'))
  const dir = join(temp.path, 'library')
  mkdirSync(dir)
  const assets = join(dir, 'media')
  const file = join(assets, name)
  mkdirSync(assets)
  mkdirSync(join(dir, 'posts'))
  function add(body = figure, id = 'sample', slug = id, publish = false) {
    const meta = article.parse({
      version: 1, id, slug, title: '範例', summary: '摘要', publishedAt: '2020-01-01',
      status: publish ? 'published' : 'draft',
      rights: publish ? 'cleared' : 'pending',
      media: publish ? 'cleared' : 'pending',
    })
    const raw = formatPost({ meta, body })
    writeFileSync(join(dir, 'posts', id + '.md'), raw)
    return raw
  }
  function select(raw?: string, id = 'sample') {
    const approved = raw ? [{ id, source: 'library', sha256: digest(raw) }] : []
    writeFileSync(join(temp.path, 'release.json'), JSON.stringify({
      siteName: 'Example', frontendReprintConfirmed: false, approved,
    }))
    return readRelease(temp.path)
  }
  return { dir, assets, file, add, select, [Symbol.dispose]: () => temp.remove() }
}

test('only explicit library approvals enter the site, search, feed, sitemap and media', () => {
  using f = fixture()
  const raw = f.add(figure, 'sample', 'first-post', true)
  f.add('Other article', 'unlisted', 'unlisted', true)
  writeFileSync(f.file, image)
  const { catalog, mediaFiles, rss, sitemap } = f.select(raw)
  assert.deepEqual(catalog.posts.map(p => p.meta.id), ['sample'])
  assert.equal(catalog.posts[0].body, figure.replace('../media/', '/media/'))
  assert.deepEqual(catalog.search.map(p => [p.id, p.publishedAt]), [['sample', '2020-01-01']])
  assert.deepEqual(mediaFiles.get(name), image)
  for (const xml of [rss, sitemap]) {
    assert.ok(xml.includes('/posts/first-post/'))
    assert.ok(!xml.includes('unlisted'))
  }
  const withdrawn = f.select()
  assert.equal(withdrawn.catalog.posts.length, 0)
  assert.equal(withdrawn.catalog.search.length, 0)
  assert.equal(withdrawn.mediaFiles.size, 0)
  assert.ok(!withdrawn.rss.includes('first-post') && !withdrawn.sitemap.includes('first-post'))
  assert.equal(readLibrary(f.dir).posts.length, 2)
})

test('a library approval cannot authorize drafts, altered files or proof articles', () => {
  using f = fixture()
  writeFileSync(f.file, image)
  assert.throws(() => f.select(f.add()), /Not cleared/)
  const raw = f.add(figure, 'sample', 'sample', true)
  f.add(figure + '\n\nEdit', 'sample', 'sample', true)
  assert.throws(() => f.select(raw), /hash mismatch/)
  f.add(figure, 'sample', 'sample', true)
  writeFileSync(f.file, Buffer.concat([image, image]))
  assert.throws(() => f.select(raw), /Media hash mismatch/)
  const proof = f.add('Example', 'sample', 'frontend-30-01', true)
  assert.throws(() => f.select(proof), /Unexpected library article/)
})

test('repository preview normalizes only rendered images and preserves caption and example', () => {
  using f = fixture()
  const example = '\n\n~~~md\n' + figure + '\n~~~'
  f.add(figure + example)
  writeFileSync(f.file, image)
  const { posts, files } = readLibrary(f.dir)
  assert.equal(posts[0].body, figure.replace('../media/', '/media/') + example)
  assert.equal(posts[0].meta.status, 'draft')
  assert.deepEqual(files.get('/media/' + name), image)
})

test('repository preview rejects missing, changed and unreferenced files', () => {
  using f = fixture()
  f.add()
  assert.throws(() => readLibrary(f.dir), /Missing library images/)
  writeFileSync(f.file, Buffer.concat([image, image]))
  assert.throws(() => readLibrary(f.dir), /Library image changed/)
  writeFileSync(f.file, image)
  writeFileSync(join(f.assets, 'unused.png'), image)
  assert.throws(() => readLibrary(f.dir), /Unexpected library image/)
})

test('repository preview rejects linked files, remote images and missing descriptions', () => {
  using f = fixture()
  for (const body of ['![](' + src + ')', '![x](https://example.org/a.png)', '![x](../other/a.png)']) {
    f.add(body)
    assert.throws(() => readLibrary(f.dir), /Invalid library image/)
  }
  f.add()
  symlinkSync(join(f.dir, 'posts', 'sample.md'), f.file)
  assert.throws(() => readLibrary(f.dir), /Invalid library file/)
})

test('repository preview keeps proof articles out by slug and id', () => {
  for (const [id, slug] of [['sample', 'frontend-30-01'], ['frontend-30-01', 'sample']]) {
    using f = fixture()
    f.add('正文', id, slug)
    assert.throws(() => readLibrary(f.dir), /Unexpected library article/)
  }
})
