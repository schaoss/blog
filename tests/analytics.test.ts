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
