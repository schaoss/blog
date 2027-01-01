import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import domino from '@mixmark-io/domino'
import sharp from 'sharp'
import { root } from '../src/archive.ts'
import { article, formatPost, digest } from '../src/content.ts'

// A disposable, synthetic site. Never grant a real draft approval for an integration test.
const fixture = mkdtempDisposableSync(join(root, '.build-sample-'))
try {
  const dir = fixture.path
  const path = (name) => join(dir, name)
  const read = (name) => readFileSync(path('dist/' + name), 'utf8')
  // Exercise the CI output check with a non-empty catalog and again after withdrawal.
  const run = () => {
    for (const script of ['src/build.ts', 'src/site/build.ts', 'tests/output.mjs'])
      execFileSync(process.execPath, [script], { cwd: dir, stdio: 'inherit' })
  }
  mkdirSync(path('tests'))
  cpSync(join(root, 'tests/output.mjs'), path('tests/output.mjs'))
  for (const file of ['src', 'data', 'assets', 'package.json'])
    cpSync(join(root, file), path(file), { recursive: true })
  mkdirSync(path('content/media'), { recursive: true })
  mkdirSync(path('content/posts'))
  const buffer = await sharp({ create: { width: 5, height: 3, channels: 3, background: '#a5c4ce' } })
    .png()
    .toBuffer()
  const file = digest(buffer) + '.png'
  // Exercise icon switching in a clean checkout without bundling real artwork.
  if (!existsSync(path('assets/g-tab-light.svg'))) {
    const sample = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="5"/></svg>'
    const png = await sharp(Buffer.from(sample)).resize(32).png().toBuffer()
    for (const mode of ['light', 'dark']) {
      writeFileSync(path('assets/g-tab-' + mode + '.svg'), sample, { flag: 'wx' })
      writeFileSync(path('assets/g-tab-' + mode + '.png'), png, { flag: 'wx' })
    }
  }
  writeFileSync(path('content/media/' + file), buffer)
  const meta = article.parse({
    version: 1,
    id: 'test-entry',
    slug: 'test-entry',
    title: 'A & B </script> 中文',
    summary: '示範 & 檢查',
    status: 'published',
    rights: 'cleared',
    media: 'cleared',
    publishedAt: '2021-01-01',
  })
  const raw = formatPost({ meta, body: '## 試讀\n\n![範例](/media/' + file + ')\n\n: 圖說與[出處](https://example.org/)\n\n只在有核准版本出現。' })
  writeFileSync(path('content/posts/test-entry.md'), raw)
  const configure = (approved) =>
    writeFileSync(
      path('content/release.json'),
      JSON.stringify({ siteName: 'Example', frontendReprintConfirmed: false, approved }),
    )
  configure([{ id: meta.id, sha256: digest(raw) }])
  run()
  const homepage = domino.createDocument(read('index.html'))
  const policy = read('_headers')
  assert.ok(policy.includes("script-src 'self' https://static.cloudflareinsights.com/beacon.min.js https://static.cloudflareinsights.com/beacon.min.js/ https://www.googletagmanager.com/gtag/js https://challenges.cloudflare.com;"))
  assert.ok(policy.includes("connect-src 'self' https://cloudflareinsights.com/cdn-cgi/rum https://www.google-analytics.com/g/collect https://region1.google-analytics.com/g/collect https://comments.garyc.fyi;"))
  assert.ok(policy.includes("frame-src https://challenges.cloudflare.com;"))
  assert.ok(policy.includes("style-src 'self'; font-src 'self'; img-src 'self';"))
  assert.ok(!policy.includes('unsafe-inline'))
  assert.equal(homepage.querySelector('#discussion'),null)
  assert.ok(homepage.querySelector('#privacy label[hidden] input[type="checkbox"]:not([checked])'))
  assert.equal(homepage.querySelector('script[src*="googletagmanager"]'), null)
  assert.ok(homepage.querySelector('footer [popovertarget="privacy"]'))
  assert.ok(homepage.querySelector('#privacy').textContent.includes('Cloudflare Web Analytics'))
  // The deferred loader can see any beacon injected by the edge before adding a fallback.
  assert.equal(homepage.querySelectorAll('script[defer][src="/assets/analytics.js"]').length, 1)
  assert.equal(homepage.querySelector('script[src*="cloudflareinsights"]'), null)
  const structured = 'script[type="application/ld+json"]'
  assert.equal(homepage.querySelectorAll(structured).length, 1)
  const website = JSON.parse(homepage.querySelector(structured).textContent)
  assert.equal(website['@type'], 'WebSite')
  assert.equal(website.name, homepage.querySelector('meta[property="og:site_name"]').content)
  assert.equal(website.url, 'https://blog.garyc.fyi/')
  assert.equal(website.url, homepage.querySelector('link[rel=canonical]').getAttribute('href'))
  assert.equal(domino.createDocument(read('archive/index.html')).querySelector(structured), null)
  const intro =
    homepage.querySelector('.hello h1').textContent + homepage.querySelector('.hello p').textContent
  assert.match(intro, /一些生活/)
  for (const selector of ['meta[name="description"]', 'meta[property="og:description"]'])
    assert.equal(homepage.querySelector(selector).getAttribute('content'), intro)
  const icons = Array.from(homepage.querySelectorAll('link[rel=icon]'))
  assert.equal(icons.length, 4)
  for (const icon of icons) {
    const asset = path('dist' + icon.getAttribute('href'))
    const { width, height, format } = await sharp(asset).metadata()
    assert.deepEqual([width, height], format === 'svg' ? [16, 16] : [32, 32])
  }
  const html = read('posts/test-entry/index.html')
  const document = domino.createDocument(html)
  assert.equal(document.querySelectorAll('script[defer][src="/assets/analytics.js"]').length, 1)
  assert.equal(document.querySelector('h1').textContent, meta.title)
  const canonical = 'https://blog.garyc.fyi/posts/test-entry/'
  assert.equal(document.querySelector('link[rel=canonical]').getAttribute('href'), canonical)
  assert.equal(document.querySelector('meta[property="og:title"]').getAttribute('content'), meta.title)
  const json = JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent)
  assert.equal(json.url, canonical)
  assert.equal(json['@type'], 'BlogPosting')
  assert.equal(json.headline, meta.title)
  assert.equal(document.querySelector('.prose img').getAttribute('alt'), '範例')
  assert.equal(document.querySelector('.prose img').getAttribute('width'), '5')
  assert.equal(document.querySelector('figure > figcaption a').textContent, '出處')
  assert.equal(document.querySelector('figure + p').textContent, '只在有核准版本出現。')
  assert.equal(JSON.parse(read('search.json')).length, 1)
  assert.ok(read('rss.xml').includes(canonical) && read('sitemap.xml').includes(canonical))
  assert.ok(existsSync(path('dist/media/' + file)))
  assert.ok(!html.includes('data-preview'))
  // Withdraw and rebuild the same output directory to catch leftover pages or media.
  configure([])
  renameSync(path('content/posts'), path('withdrawn'))
  renameSync(path('content/media'), path('withdrawn-media'))
  renameSync(path('assets'), path('all-assets'))
  mkdirSync(path('assets'))
  for (const name of ['base.css', 'site.css', 'mode.js', 'site.js', 'analytics.js', 'comments.js', 'comments.css'])
    cpSync(path('all-assets/' + name), path('assets/' + name))
  run()
  const empty = domino.createDocument(read('index.html'))
  assert.equal(empty.querySelector('.logo').textContent.trim(), 'Example')
  assert.equal(empty.querySelectorAll('img, link[rel=icon], #look').length, 0)
  assert.ok(!existsSync(path('dist/assets/g-tab-light.svg')))
  assert.ok(!existsSync(path('dist/posts/test-entry/index.html')))
  assert.ok(!existsSync(path('dist/media/' + file)))
  for (const name of ['index.html', 'archive/index.html', 'rss.xml', 'sitemap.xml', 'search.json'])
    assert.ok(!read(name).includes('test-entry'))
  console.log('Synthetic publish and withdrawal passed.')
} finally {
  fixture.remove()
}
