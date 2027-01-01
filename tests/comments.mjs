import { chromium } from 'playwright'
import AxeBuilder from '@axe-core/playwright'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import { siteOrigin as site, commentsEnabled } from '../src/address.ts'

const root = resolve(import.meta.dirname, '../dist')
const csp = readFileSync(root + '/_headers', 'utf8').match(/Content-Security-Policy: (.+)/)[1]
const [article] = JSON.parse(readFileSync(root + '/search.json', 'utf8'))
const service = 'https://comments.garyc.fyi'
const challenge = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
const brave = '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser'

// Run production assets under their expected origin with all network traffic intercepted.
export async function withPage(width, respond, exercise) {
  const browser = await chromium.launch({
    executablePath: process.env.BROWSER_PATH || (existsSync(brave) ? brave : undefined),
    args: ['--disable-background-networking', '--disable-component-update'],
  })
  try {
    const ctx = await browser.newContext({
      viewport: { width, height: 950 },
      locale: 'zh-TW',
      serviceWorkers: 'block',
      hasTouch: width < 600,
      colorScheme: width === 390 ? 'dark' : 'light',
      reducedMotion: 'reduce',
    })
    const failures = []
    const calls = { reads: 0, posts: [], widgets: 0, modules: 0 }
    await ctx.route('**/*', async (route) => {
      const req = route.request()
      const url = new URL(req.url())
      if (url.origin === site || url.origin === 'https://preview.example.org') {
        const file = resolve(root, '.' + url.pathname + (url.pathname.endsWith('/') ? 'index.html' : ''))
        if (file.startsWith(root + sep) && existsSync(file)) {
          if (url.pathname === '/assets/comments.js') calls.modules++
          return route.fulfill({
            path: file,
            headers: { 'Content-Security-Policy': csp, 'X-Content-Type-Options': 'nosniff' },
          })
        }
      }
      if (url.origin === 'https://static.cloudflareinsights.com' && url.pathname === '/beacon.min.js')
        return route.fulfill({ contentType: 'text/javascript', body: '' })
      if (url.href === challenge) {
        calls.widgets++
        return route.fulfill({
          contentType: 'text/javascript',
          body: 'window.turnstile={render(el, options){window.verify=options; return "widget"}, remove(){window.verify=null}}',
        })
      }
      if (url.origin === service && url.pathname === '/api/comment') {
        const headers = {
          'Access-Control-Allow-Origin': site,
          'Access-Control-Allow-Headers': 'Content-Type',
          'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        }
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
        if (req.headers().cookie || req.headers().referer || req.headers().origin !== site)
          failures.push('unexpected credentials or origin')
        if (req.method() === 'POST') calls.posts.push(req.postDataJSON())
        else {
          calls.reads++
          if (url.searchParams.get('path') !== article.url) failures.push('incorrect article path')
        }
        const response = await respond(req, calls, article.url)
        return route.fulfill({ headers, ...response })
      }
      failures.push('unexpected request to ' + url.origin)
      return route.abort()
    })
    const page = await ctx.newPage()
    page.setDefaultTimeout(5500)
    page.on('pageerror', (err) => failures.push(err.message))
    const open = async () => {
      await page.goto('about:blank')
      await page.goto(site + article.url + '?ref=test#discussion')
      await page.locator('#open-chat').click()
      await page.locator('#chat-panel').waitFor()
      await page.locator('#chat-loading').waitFor({ state: 'hidden' })
    }
    const solve = async () => {
      await page.locator('#chat-send').click()
      await page.waitForFunction(() => !!window.verify)
      await page.evaluate(() => window.verify.callback('example-pass'))
      await page.locator('#chat-status').filter({ hasText: '看過後才會公開' }).waitFor()
    }
    await exercise({ page, calls, open, solve, path: article.url })
    assert.deepEqual(failures, [])
  } finally {
    await browser.close()
  }
}

function fixture(req, calls, url) {
  if (req.method() === 'POST') {
    if (calls.posts.length === 1) return { status: 429, json: { errno: 1 } }
    return { json: { errno: 0, data: { objectId: '5', status: 'waiting' } } }
  }
  if (calls.reads === 1) return { status: 503, json: { errno: 1 } }
  const note = {
    url,
    objectId: '1',
    status: 'approved',
    time: 1767225600000,
    nick: '讀者',
    comment: '&lt;div&gt; &amp;lt;<br>🎧',
  }
  const page = new URL(req.url()).searchParams.get('page')
  const data =
    page === '1'
      ? [
          {
            ...note,
            children: [
              { ...note, objectId: '2', type: 'administrator', comment: '謝謝補充！' },
              { ...note, objectId: '3', status: 'waiting' },
            ],
          },
          { ...note, url: '/posts/another/' },
          { ...note, status: 'waiting' },
        ]
      : [note, { ...note, objectId: '4', nick: '第二位', comment: '第二頁' }]
  return { json: { errno: 0, data: { totalPages: 2, data } } }
}

async function check(width) {
  await withPage(width, fixture, async ({ page, calls, open, solve, path }) => {
    const $ = (s) => page.locator(s)
    const click = (s) => $(s).click()
    const input = $('#chat-text')
    const send = $('#chat-send')
    await page.goto('https://preview.example.org' + path)
    assert.ok(await $('#discussion').isHidden())
    await page.goto(site + path)
    await $('#open-chat').waitFor()
    await click('footer [popovertarget="privacy"]')
    assert.match(await $('#privacy').innerText(), /審核通過後公開/)
    await click('#privacy button[popovertargetaction="hide"]')
    assert.deepEqual(calls, { reads: 0, posts: [], widgets: 0, modules: 0 })
    await open()
    assert.match(await $('#chat-feedback').innerText(), /暫時/)
    await click('#chat-more')
    await input.waitFor()
    assert.equal(await $('.chat-note').count(), 2)
    assert.equal(await $('.chat-author').count(), 1)
    assert.equal(await $('.chat-body p').first().textContent(), '<div> &lt;\n🎧')
    await click('#chat-more')
    await $('#chat-more').waitFor({ state: 'hidden' })
    assert.equal(await $('.chat-note').count(), 3)
    await click('#open-chat')
    await click('#open-chat')
    assert.equal(calls.reads, 3)
    assert.ok(await send.isDisabled())
    await input.fill('字'.repeat(501))
    assert.ok(await send.isDisabled())
    await input.fill('想法')
    await input.press('/')
    assert.equal(await input.inputValue(), '想法/')
    await input.fill('想法')
    await $('#chat-name').fill('Ｇａｒｙ')
    assert.ok(await send.isDisabled())
    await $('#chat-name').fill('')
    await click('#emoji-toggle')
    const menu = $('#emoji-menu')
    const metrics = await menu.evaluate((el) => ({
      rows: new Set([...el.children].map((n) => n.offsetTop)).size,
      overflow: el.scrollWidth > el.clientWidth,
      min: Math.min(...[...el.children].map((n) => Math.min(n.offsetWidth, n.offsetHeight))),
      fits: document.documentElement.scrollWidth <= innerWidth,
    }))
    assert.deepEqual(metrics, { rows: 1, overflow: width < 600, min: 44, fits: true })
    if (process.argv.includes('--capture'))
      await $('#discussion').screenshot({ path: '.cache/discussion-' + width + '.png' })
    const { violations } = await new AxeBuilder({ page }).include('#discussion').analyze()
    assert.deepEqual(
      violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      [],
    )
    if (metrics.overflow) {
      await click('.chat-arrows button:last-child')
      await page.waitForFunction(() => document.querySelector('#emoji-menu').scrollLeft > 0)
    }
    await $('.chat-emoji').first().focus()
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    assert.equal(await input.inputValue(), '想法🎧')
    assert.equal(await $('#chat-counter').innerText(), '3 / 500')
    await click('#reply-1')
    await input.fill('回覆草稿')
    await click('#chat-target button')
    assert.equal(await input.inputValue(), '想法🎧')
    assert.equal(calls.widgets, 0)
    await send.click()
    await page.waitForFunction(() => !!window.verify)
    await click('#chat-cancel')
    assert.equal(calls.posts.length, 0)
    assert.equal(await input.inputValue(), '想法🎧')
    await send.click()
    await page.evaluate(() => window.verify['error-callback']())
    await $('#chat-error').filter({ hasText: '驗證未完成' }).waitFor()
    await send.click()
    await page.evaluate(() => window.verify.callback('example-pass'))
    await $('#chat-error').filter({ hasText: '60 秒' }).waitFor()
    assert.equal(await input.inputValue(), '想法🎧')
    await solve()
    assert.equal(await input.inputValue(), '')
    assert.deepEqual(calls.posts.at(-1), {
      url: path,
      nick: '路過的讀者',
      comment: '想法🎧',
      turnstile: 'example-pass',
    })
    await input.fill('保留這一則')
    await click('#reply-1')
    assert.equal(await input.inputValue(), '回覆草稿')
    await $('#chat-name').fill('阿明')
    await solve()
    assert.deepEqual(calls.posts.at(-1), {
      url: path,
      nick: '阿明',
      comment: '回覆草稿',
      pid: '1',
      rid: '1',
      turnstile: 'example-pass',
    })
    assert.equal(await input.inputValue(), '保留這一則')
    assert.equal(await $('.chat-note').count(), 3)
    assert.equal(calls.widgets, 1)
    assert.equal(calls.posts.length, 3)
  })
  console.log('Moderated comments OK at ' + width + 'px')
}

if (import.meta.main && commentsEnabled && article) for (const width of [320, 390, 1440]) await check(width)
