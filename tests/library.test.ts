import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempDisposableSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { article, digest, formatPost } from '../src/content.ts'
import { readLibrary } from '../src/site/library.ts'

const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
)
const name = digest(image) + '.png'
const src = '../media/' + name
const figure = '![說明](' + src + ')\n\n: 圖說'

function fixture() {
  const temp = mkdtempDisposableSync(join(realpathSync(tmpdir()), 'blog-library-'))
  const dir = temp.path
  const assets = join(dir, 'media')
  const file = join(assets, name)
  mkdirSync(assets)
  mkdirSync(join(dir, 'posts'))
  function add(body = figure, id = 'sample', slug = id) {
    const meta = article.parse({
      version: 1, id, slug, title: '範例', summary: '摘要', publishedAt: '2020-01-01',
      status: 'draft', rights: 'pending', media: 'pending',
    })
    writeFileSync(join(dir, 'posts', id + '.md'), formatPost({ meta, body }))
  }
  return { dir, assets, file, add, [Symbol.dispose]: () => temp.remove() }
}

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
