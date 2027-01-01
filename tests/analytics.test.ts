import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import domino from '@mixmark-io/domino'
import { siteOrigin } from '../src/address.ts'

const code = readFileSync(new URL('../assets/analytics.js', import.meta.url), 'utf8')
const src = 'https://static.cloudflareinsights.com/beacon.min.js'

function load(origin: string, html = '') {
  const document = domino.createDocument(html)
  for (let i = 0; i < 2; i++) runInNewContext(code, { document, location: { origin } })
  return document.querySelectorAll('script')
}

test('load the public blog beacon once and respect automatic injection', () => {
  const scripts = load(siteOrigin)
  assert.equal(scripts.length, 1)
  assert.equal(scripts[0].getAttribute('src'), src)
  assert.equal(scripts[0].getAttribute('type'), 'module')
  const settings = JSON.parse(scripts[0].getAttribute('data-cf-beacon') || '{}')
  assert.match(settings.token, /^[0-9a-f]{32}$/)
  assert.equal(settings.spa, false)
  for (const attrs of ['data-cf-beacon="{}"', 'src="' + src + '/v1"']) {
    const existing = load(siteOrigin, '<script id="edge" ' + attrs + '></script>')
    assert.equal(existing.length, 1)
    assert.equal(existing[0].id, 'edge')
  }
})

test('do not measure previews, unrelated hosts or unencrypted pages', () => {
  for (const origin of ['http://localhost:4328', 'https://blog.garyc.fyi.example', 'http://blog.garyc.fyi'])
    assert.equal(load(origin).length, 0)
  assert.equal(load(siteOrigin, '<html data-preview="local"></html>').length, 0)
})

test('GA4 is opt-in, separate from the Cloudflare beacon and limited to one canonical view', () => {
  const scripts: { src: string }[] = []
  const events: Record<string, () => void> = {}
  const input = {
    dataset: {}, checked: false, closest: () => ({}),
    addEventListener: (name: string, handler: () => void) => { events[name] = handler },
  }
  const page = siteOrigin + '/posts/example/'
  const document = {
    documentElement: { hasAttribute: () => false },
    querySelector: (s: string) => s === '#analytics-choice input' ? input : s === 'link[rel=canonical]' ? { href: page } : {},
    createElement: () => ({}), head: { appendChild: (node: { src: string }) => scripts.push(node) },
    referrer: 'https://example.org/private?term=hidden',
  }
  const window = { addEventListener() {}, dataLayer: [] as unknown[][], 'ga-disable-G-LWJQTDEFRR': false }
  const ctx = { document, window, URL, URLSearchParams, location: new URL(page + '#section') }
  for (let i = 0; i < 2; i++) runInNewContext(code, ctx)
  assert.equal(scripts.length, 0)
  input.checked = true
  events.change()
  input.checked = false
  events.change()
  assert.equal(window['ga-disable-G-LWJQTDEFRR'], true)
  input.checked = true
  events.change()
  assert.deepEqual(scripts.map(s => s.src), ['https://www.googletagmanager.com/gtag/js?id=G-LWJQTDEFRR'])
  assert.equal(window.dataLayer.filter(item => item[1] === 'page_view').length, 1)
  const settings = window.dataLayer.find(item => item[0] === 'config')![2] as Record<string, unknown>
  assert.equal(settings.page_location, page)
  assert.equal(settings.page_referrer, 'https://example.org')
  assert.equal(settings.send_page_view, false)
})
