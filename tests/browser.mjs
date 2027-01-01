import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import { existsSync, readFileSync, chmodSync } from 'node:fs'
import assert from 'node:assert/strict'
const brave = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'
const origin = 'http://127.0.0.1:4328'
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_PATH || (existsSync(brave) ? brave : undefined),
})
try {
  const context = await browser.newContext({
    baseURL: origin,
    colorScheme: 'light',
    viewport: { width: 1440, height: 1000 },
  })
  const failures = []
  await context.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue()
    failures.push('external request')
    return route.abort()
  })
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', (e) => failures.push(e.name))
  page.on('response', (res) => {
    if (res.status() >= 400) failures.push(res.status())
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') failures.push(msg.text().slice(0, 70))
  })
  async function check(name, snap = true) {
    await page.evaluate(() => document.fonts.ready)
    await page.evaluate(async () => {
      await Promise.all([...document.images].filter((i) => i.loading !== 'lazy').map((i) => i.decode()))
    })
    if (snap && process.argv.includes('--capture')) {
      const path = '../blog-private/' + name + '.png'
      await page.screenshot({ path })
      chmodSync(path, 0o600)
    }
    const diff = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (diff) failures.push([name, 'overflow', diff])
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    for (const v of results.violations)
      failures.push([name, v.id, v.nodes[0].target, v.nodes[0].failureSummary?.slice(0, 185)])
  }
  const home = await page.goto('/')
  assert.equal(home.status(), 200)
  assert.match(home.headers()['x-robots-tag'], /noindex/)
  assert.match(home.headers()['cache-control'], /no-store/)
  assert.match(home.headers()['content-security-policy'], /script-src 'self';/)
  assert.match(home.headers()['content-security-policy'], /connect-src 'self';/)
  assert.doesNotMatch(home.headers()['content-security-policy'], /cloudflareinsights|google/)
  assert.equal(await page.locator('script[src*="analytics"]').count(), 0)
  await check('home')
  async function checkIcons(mode) {
    const selected = await page
      .locator('link[rel=icon]')
      .evaluateAll((links) =>
        links.filter((link) => matchMedia(link.media).matches).map((link) => new URL(link.href).pathname),
      )
    assert.deepEqual(selected, ['/assets/g-tab-' + mode + '.png', '/assets/g-tab-' + mode + '.svg'])
    for (const url of selected) assert.equal((await context.request.get(url)).status(), 200)
  }
  await checkIcons('light')
  assert.equal(await page.locator('.hello p').textContent(), '聊聊最近玩的東西、一些生活、還有很多好奇。')
  await page.locator('#look').click()
  assert.match(await page.locator('#look img').getAttribute('src'), /ball/)
  const transition = await page.evaluate(async () => {
    const root = document.documentElement
    const colors = () => [
      getComputedStyle(root).backgroundColor,
      getComputedStyle(document.querySelector('.story h3')).color,
      getComputedStyle(root).backgroundImage,
    ]
    const start = colors()
    document.querySelector('#theme').click()
    const fades = root.getAnimations()
    const paper = fades.find((a) => a.transitionProperty === '--gary-paper')
    if (!paper) throw new Error('Missing palette fade')
    const duration = paper.effect.getTiming().duration
    for (const a of fades) a.currentTime = duration / 2
    const mid = colors()
    await Promise.all(fades.map((a) => a.finished))
    const end = colors()
    return {
      duration,
      changed: mid.map((value, i) => value !== start[i] && value !== end[i] && start[i] !== end[i]),
    }
  })
  assert.deepEqual(transition, { duration: 180, changed: [true, true, true] })
  await checkIcons('dark')
  await page.mouse.move(0, 0)
  await check('dark')
  await page.reload()
  assert.equal(await page.locator('html').getAttribute('data-gary-mode'), 'dark')
  await checkIcons('dark')
  assert.equal(await page.evaluate(() => document.documentElement.getAnimations().length), 0)
  assert.match(await page.locator('#look img').getAttribute('src'), /ball/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('#theme').click()
  assert.equal(await page.evaluate(() => document.documentElement.getAnimations({ subtree: true }).length), 0)
  await checkIcons('light')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.keyboard.press('/')
  const index = await (await context.request.get('/search.json')).json()
  const sample = index.find((entry) => entry.url === '/posts/web-audio-23/')
  const query = page.locator('#query')
  await query.fill('no-matching-post-987456')
  await page.getByText('找不到文章', { exact: false }).waitFor()
  await query.fill(sample.title.slice(4))
  await page.locator('#matches a').first().waitFor()
  await check('search', false)
  await page.keyboard.press('Escape')
  await page.locator('#search').click()
  await query.fill(sample.title)
  await page.locator('#matches a').first().click()
  await page.waitForURL('**/posts/web-audio-23/')
  await check('read')
  assert.equal(await page.locator('.siblings a').count(), 2)
  assert.ok((await page.locator('.demos a').first().getAttribute('href')).includes('bpm='))
  await page.locator('.siblings a').last().click()
  await page.waitForURL('**/posts/web-audio-24/')
  await page.goto('/archive/')
  assert.equal(await page.locator('.item').count(), 44)
  await page.goto('/series/')
  assert.equal(await page.locator('.item').count(), 31)
  await page.goto('/works/')
  assert.equal(await page.locator('.list h2').count(), 3)
  await check('works', false)
  const privateJson = (name) => JSON.parse(readFileSync('../blog-private/' + name + '.json', 'utf8'))
  const held = new Set()
  const urls = new Map(privateJson('media/manifest').map((r) => [r.url, r.file]))
  const rows = privateJson('inventory').rows
  const reviewed = privateJson('reviews.v1')
  for (const r of reviewed) {
    const row = rows.find((row) => row.id === r.id)
    r.images.forEach((image, i) => {
      if (image.hold) held.add('/media/' + urls.get(row.images[i].url))
    })
  }
  assert.equal(held.size, 11)
  const blocked = [
    '/rss.xml',
    '/sitemap.xml',
    '/.cache/site.json',
    '/posts/frontend-30-01/',
    '/content/release.json',
    '/media/manifest.json',
    '/reviews.v1.json',
    ...held,
  ]
  for (const url of blocked) assert.equal((await context.request.get(url)).status(), 404)
  assert.equal(index.length, 44)
  assert.ok(index.every((entry) => reviewed.some((r) => '/posts/' + r.id + '/' === entry.url)))
  let count = 0,
    captions = 0,
    omitted = 0,
    animations = 0,
    copied = false
  await page.setViewportSize({ width: 320, height: 744 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  for (const entry of index) {
    await page.goto(entry.url)
    const r = reviewed.find((r) => '/posts/' + r.id + '/' === entry.url)
    const row = rows.find((row) => row.id === r.id)
    const labels = await page.locator('.prose figure > figcaption').evaluateAll((nodes) =>
      nodes.map((node) => node.textContent.replace(/\s+/gu, ' ').trim()),
    )
    assert.deepEqual(labels, row.images.map((i) => i.caption).filter(Boolean))
    captions += labels.length
    assert.equal(await page.locator('.prose p figure, .prose figcaption img').count(), 0)
    const media = await page
      .locator('.prose img,.prose .animation,.prose .omitted')
      .evaluateAll((nodes) =>
        nodes.map((n) => [
          n.alt || n.dataset.description || n.textContent.replace('暫不載入此圖 · ', ''),
          n.className,
        ]),
      )
    assert.deepEqual(
      media.map((m) => m[0]),
      r.images.map((i) => i.alt),
    )
    count += media.length
    omitted += media.filter((m) => m[1] === 'omitted').length
    assert.equal(await page.locator('link[rel="canonical"]').count(), 0)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
    if (!copied && (await page.locator('[data-copy]').count())) {
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: (s) => {
              window.copied = s
            },
          },
        })
      })
      await page.locator('[data-copy]').first().click()
      assert.equal(
        await page.evaluate(() => window.copied),
        await page.locator('pre code').first().textContent(),
      )
      copied = true
    }
    if (media.some((m) => m[1] === 'animation')) {
      assert.equal(await page.locator('.animation img').count(), 0)
      const play = page.locator('.play').first()
      await play.click()
      await page
        .locator('.animation img')
        .first()
        .evaluate((img) => img.decode())
      await play.click()
      assert.equal(await page.locator('.animation img').count(), 0)
      animations++
    }
    await page.evaluate(async () => {
      await Promise.all(
        [...document.querySelectorAll('.prose img')].map((img) => {
          img.loading = 'eager'
          return img.decode()
        }),
      )
    })
  }
  assert.ok(animations > 0 && copied)
  assert.deepEqual([count, omitted], [135, 11])
  assert.equal(captions, 28)
  console.log({ count, captions, omitted, animatedPosts: animations })
  await page.evaluate(() => localStorage.clear())
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await checkIcons('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await checkIcons('light')
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/')
    await check('mobile-' + width)
    await page.locator('.story').first().click()
    await check('post-' + width)
    const caption = page.locator('.prose figcaption').first()
    const sizes = await caption.evaluate((node) => [
      parseFloat(getComputedStyle(node).fontSize),
      parseFloat(getComputedStyle(node.closest('.prose')).fontSize),
    ])
    assert.ok(sizes[0] >= 14 && sizes[0] < sizes[1])
    await page.emulateMedia({ colorScheme: 'dark' })
    await check('captions-dark-' + width, false)
    await page.emulateMedia({ colorScheme: 'light' })
  }
  console.log({ failures })
  assert.deepEqual(failures, [])
} finally {
  await browser.close()
}
