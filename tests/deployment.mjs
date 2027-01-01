import assert from 'node:assert/strict'
import test from 'node:test'
import config from '../cloudflare.config.ts'
import builds from '../cloudflare-build.json' with { type: 'json' }
import { checkRelease, keepHoldingPage } from '../scripts/deploy.mjs'

test('only the blog custom domain and release branch are enabled', () => {
  const { worker } = config
  assert.equal(worker.name, 'blog')
  assert.deepEqual(worker.domains, ['blog.garyc.fyi'])
  assert.equal(worker.workersDev, false)
  assert.equal(worker.previewUrls, false)
  assert.equal('routes' in worker || 'main' in worker, false)
  assert.equal(worker.assets.notFoundHandling, '404-page')
  assert.deepEqual(builds.branch, ['workers-release'])
  assert.equal(builds.deploy, 'node scripts/deploy.mjs')
})

test('the checkout and both remote refs must be the same tested revision', () => {
  const sha = 'a'.repeat(40)
  const other = 'b'.repeat(40)
  const env = { WORKERS_CI: '1', WORKERS_CI_BRANCH: 'workers-release', WORKERS_CI_COMMIT_SHA: sha }
  const refs = (master, release) =>
    master + '\trefs/heads/master\n' + release + '\trefs/heads/workers-release\n'
  assert.doesNotThrow(() => checkRelease(env, sha, refs(sha, sha)))
  for (const remote of ['', refs(sha, other), refs(other, sha)])
    assert.throws(() => checkRelease(env, sha, remote), /no longer matches/)
  assert.throws(() => checkRelease(env, other, refs(sha, sha)), /checkout/)
  for (const branch of ['master', 'feature', '']) {
    assert.throws(() => checkRelease({ ...env, WORKERS_CI_BRANCH: branch }, sha, refs(sha, sha)), /checkout/)
  }
})

test('keep the initial holding page but publish approved posts and later withdrawals', async () => {
  const initial = () => new Response('<h1>部落格準備中</h1>', { headers: { 'X-Robots-Tag': 'noindex, nofollow' } })
  assert.equal(await keepHoldingPage(0, initial), true)
  assert.equal(await keepHoldingPage(1, () => assert.fail('unexpected request')), false)
  assert.equal(await keepHoldingPage(0, () => new Response('<h1>Published</h1>')), false)
  await assert.rejects(keepHoldingPage(0, () => new Response('', { status: 503 })), /Cannot verify/)
})
