import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { siteOrigin } from '../src/address.ts'

export function checkRelease(env, head, remote) {
  const sha = env.WORKERS_CI_COMMIT_SHA
  if (env.WORKERS_CI !== '1' || env.WORKERS_CI_BRANCH !== 'workers-release' ||
      !/^[a-f0-9]{40}$/.test(sha) || head !== sha)
    throw new Error('Expected the tested Workers Builds checkout')
  const refs = new Map(remote.trim().split('\n').map(row => row.split('\t').reverse()))
  if (['master', 'workers-release'].some(branch => refs.get('refs/heads/' + branch) !== sha))
    throw new Error('Release no longer matches the latest tested master')
}

// The initial empty catalog must not replace the holding page. Once the site
// is live, withdrawing the final article must still remove its public files.
export async function keepHoldingPage(count, request = fetch) {
  if (count > 0) return false
  const response = await request(siteOrigin + '/', {
    headers: { 'User-Agent': 'Blog-Release-Check/1.0' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('Cannot verify current blog homepage')
  return /\bnoindex\b/i.test(response.headers.get('x-robots-tag') ?? '') &&
    (await response.text()).includes('<h1>部落格準備中</h1>')
}

if (import.meta.main) {
  const posts = JSON.parse(readFileSync('dist/search.json', 'utf8'))
  const hold = await keepHoldingPage(posts.length)
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', timeout: 30000 }).trim()
  checkRelease(process.env, git('rev-parse', 'HEAD'), git('ls-remote',
    'https://github.com/schaoss/blog.git', 'refs/heads/master', 'refs/heads/workers-release'))
  const args = ['--yes', 'cf@1.4.0', 'deploy', './dist']
  if (hold) {
    console.log('No approved posts yet. Checking the build and keeping the holding page.')
    args.push('--dry-run')
  }
  execFileSync('npx', args, { stdio: 'inherit' })
}
