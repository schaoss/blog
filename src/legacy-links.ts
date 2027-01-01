import { visit } from 'unist-util-visit'
import { toString } from 'mdast-util-to-string'
import { siteOrigin } from './address.ts'
import { parser, type Article } from './content.ts'

type Entry = Pick<Article, 'slug' | 'sources' | 'series'>

// Match imported source IDs, never titles or an arbitrary URL containing an ID.
export function legacyLinks(catalog: Entry[], repairs: ReadonlyMap<string, string | null> = new Map()) {
  const sources = new Map(
    catalog.flatMap((post) => post.sources.map((s) => [s.platform + ':' + s.sourceId, post] as const)),
  )
  const find = (key: string, label: string) =>
    catalog.find((post) => post.series?.key === key && post.series.label === label)

  function resolve(href: string, from: Entry, label: string) {
    const url = URL.parse(href)
    if (!url || url.username || url.password || url.hash || !/^https?:$/.test(url.protocol)) return
    const path = url.pathname
    let target: Entry | undefined
    if (url.host === 'medium.com') {
      const match = path.match(/^\/(?:p|schaoss-blog)\/(?:[^/]+-)?([a-f0-9]{1,16})\/?$/)
      if (match) target = sources.get('medium:' + match[1])
      else if (path === '/schaoss-blog/tagged/' + encodeURIComponent('前端三十'))
        target = find('frontend-30', '彙整')
      // Only this citation names chapter 03 but links to chapter 02.
      if (
        from.series?.key === 'frontend-30' &&
        from.series.label === '20' &&
        target?.series?.key === 'frontend-30' &&
        target.series.label === '02' &&
        label.startsWith('03. [CSS] Reflow')
      )
        target = find('frontend-30', '03')
    } else if (url.host === 'ithelp.ithome.com.tw') {
      if (path === '/users/20111380/ironman/1783' && find('web-audio', '00'))
        return siteOrigin + '/series/#web-audio'
      const match = path.match(/^\/articles\/(\d{8})\/?$/)
      if (match) target = sources.get('ithome:' + match[1])
      // The cache article's reference to Web Storage mistakenly points to itself.
      if (
        from.series?.key === 'frontend-30' &&
        from.series.label === '23' &&
        target?.slug === from.slug &&
        label === '先前'
      )
        target = find('frontend-30', '20')
    }
    if (!target || target.slug === from.slug) return
    const proof = from.series?.key === 'frontend-30'
    const privateTarget = target.series?.key === 'frontend-30'
    if (!proof && privateTarget) return
    // The isolated proof server has no copies of the public posts.
    return (proof && !privateTarget ? siteOrigin : '') + '/posts/' + target.slug + '/'
  }

  return (body: string, from: Entry) => {
    const edits: { start: number; end: number; value: string }[] = []
    visit(parser.parse(body), 'link', (node) => {
      const start = node.position?.start.offset
      const end = node.position?.end.offset
      if (start === undefined || end === undefined) throw new Error('Missing link location')
      const raw = body.slice(start, end)
      const label = raw.slice(1, raw.lastIndexOf(']('))
      const repair = repairs.get(node.url)
      const href = repair === undefined ? resolve(node.url, from, toString(node)) : repair
      if (href === undefined) return
      const suffix = '](' + node.url + (node.title ? ' "' + node.title + '"' : '') + ')'
      if (!raw.startsWith('[') || !raw.endsWith(suffix)) throw new Error('Review link syntax in ' + from.slug)
      if (href === null) {
        edits.push({ start, end, value: label })
        return
      }
      const title = node.title && node.title !== node.url ? ' "' + node.title + '"' : ''
      const text = repair === undefined ? label.replace(/_medium\.com$/, '_blog.garyc.fyi') : label
      edits.push({ start, end, value: '[' + text + '](' + href + title + ')' })
    })
    for (const { start, end, value } of edits.reverse()) body = body.slice(0, start) + value + body.slice(end)
    return body
  }
}
