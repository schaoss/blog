import domino from '@mixmark-io/domino'
import TurndownService from 'turndown'
import { article, digest, inspect, parser, series as collections, taipeiDay, type Post, type Source, type Article } from './content.ts'
import { figureCaptions } from './figures.ts'
import { isDeepStrictEqual } from 'node:util'
import { examples, legacy, lookup } from './catalog.ts'

export type Conversion = Post & {
  changes: string[]
  rawHash: string
  code: string[]
  coverCount: number
  mediaInfo?: { url: string; caption: string; width: number; height: number }[]
}
const clean = (s: string) => s.replace(/\s+/gu, ' ').trim()
const text = (el: Element | null) => clean(el?.textContent ?? '')
const all = (parent: ParentNode, query: string) => Array.from(parent.querySelectorAll(query))
// Match the known block, never a whole section by keyword alone.
export function stripPromotion(root: Element, changes: string[], config = legacy) {
  const { offer, book, cover } = config
  if (!offer || !book || !cover) throw new Error('Missing promotion mapping')
  const links = all(root, 'a[href]').filter((link) => link.getAttribute('href') === offer)
  const section = links[0]?.closest('section')
  const content = text(section)
  if (
    links.length !== 2 ||
    !section ||
    section !== links[1].closest('section') ||
    all(section, 'img').length !== 1 ||
    section.querySelector('img')?.getAttribute('data-image-id') !== cover ||
    all(section, 'a').length !== 2 ||
    all(section, '.graf').length !== 4 ||
    (content !== book && content !== book + 'Node.js')
  )
    throw new Error('Unexpected promotion layout. Review before importing.')
  const tail = content.slice(book.length)
  changes.push('移除書封、宣傳文字與兩個購書連結')
  if (tail) {
    const line = section.ownerDocument.createElement('p')
    line.textContent = tail
    section.replaceWith(line)
    changes.push('請核對廣告尾端保留的 Node.js 原文片段')
  } else section.remove()
}

function markdown(root: HTMLElement) {
  const md = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-', codeBlockStyle: 'fenced' })
  md.addRule('heading', {
    filter: ['h3', 'h4'],
    replacement: (body, n) => '\n\n' + (n.nodeName === 'H3' ? '## ' : '### ') + body + '\n\n',
  })
  md.addRule('codeBlock', {
    filter: 'pre',
    replacement: (_, n) => {
      const raw = n.textContent ?? ''
      const fence = '`'.repeat(Math.max(3, ...(raw.match(/`+/g) ?? []).map((t) => t.length + 1)))
      return '\n\n' + fence + '\n' + raw + '\n' + fence + '\n\n'
    },
  })
  // Underscores inside words don't delimit emphasis, including adjacent CJK characters.
  md.addRule('captionEmphasis', {
    filter: (node) =>
      (node.nodeName === 'EM' || node.nodeName === 'I') &&
      !!node.closest('figcaption') &&
      (/[\p{L}\p{N}]$/u.test(node.previousSibling?.nodeValue ?? '') ||
        /^[\p{L}\p{N}]/u.test(node.nextSibling?.nodeValue ?? '')),
    replacement: (body) => '*' + body + '*',
  })
  md.addRule('caption', { filter: 'figcaption', replacement: (body) => '\n\n: ' + body + '\n\n' })
  // Angle brackets in instructional prose are examples, not raw HTML.
  const escape = md.escape.bind(md)
  md.escape = (s) => escape(s).replace(/</g, '&lt;')
  return md.turndown(root).trim()
}

export function convertMedium(raw: string, config = legacy): Conversion | null {
  const doc = domino.createDocument(raw.replace(/\u0008/g, ''))
  const root = doc.querySelector<HTMLElement>('.e-content')
  const title = text(root?.querySelector('.graf--title') ?? null)
  if (!root) throw new Error('Medium body not found')
  if (!title && !doc.querySelector('.p-tags')) return null
  if (!title || all(root, '.graf--title').length !== 1) throw new Error('Ambiguous Medium post')
  const time = doc.querySelector('.dt-published')
  const timestamp = time?.getAttribute('datetime')
  const url = time?.closest('a')?.getAttribute('href')
  const sourceId = url?.match(/^https:\/\/medium\.com\/p\/([a-f0-9]+)$/)?.[1]
  if (!sourceId || !timestamp || !url) throw new Error('Missing Medium provenance')
  const publishedAt = taipeiDay(timestamp)
  const sources: Source[] = [
    {
      platform: 'medium',
      sourceId,
      url,
      title: text(doc.querySelector('.p-name')) || title,
      publishedAt,
      timestamp,
    },
  ]
  const changes: string[] = []
  if (raw.includes('\u0008')) changes.push('移除匯出檔的退格控制字元')
  const label = title === collections['frontend-30'].title + '系列彙整'
    ? '彙整'
    : title.match(/^前端三十｜(\d{2})\./)?.[1]
  const [standalone, original] = config.independent[sourceId] ?? []
  let series: Article['series']
  if (label) {
    const it = lookup('frontend-30', label)
    const sync = all(root, '.graf--mixtapeEmbed').filter(
      (e) => text(e.previousElementSibling) === '本文同步發表於 2020 IT 邦幫忙鐵人賽',
    )
    if (sync.length !== 1 || sync[0].querySelector('a')?.getAttribute('href') !== it.source.url)
      throw new Error('Series cross-reference mismatch ' + label)
    series = it.series
    sources.unshift(it.source)
    stripPromotion(root, changes, config)
  } else if (!standalone) throw new Error('Unclassified Medium post ' + sourceId)
  if (original) changes.push('對照舊稿 doc/' + original + '.md，採 Medium 正文，版本仍待核對')
  const id = series ? 'frontend-30-' + (label === '彙整' ? 'summary' : label) : standalone
  const subtitle = text(root.querySelector('.graf--subtitle'))
  all(root, '.graf--title, .graf--subtitle, .section-divider, .js-mixtapeImage').forEach((el) => el.remove())
  if (root.querySelector('script, style, form, object, embed, svg, video, audio, template, base, link'))
    throw new Error('Unsupported active element in ' + id)
  for (const frame of all(root, 'iframe')) {
    const src = frame.getAttribute('src') ?? ''
    const video = src.match(/^https:\/\/www\.youtube\.com\/embed\/([\w-]{11})(?:\?.*)?$/)
    const anchor = doc.createElement('a')
    if (video) {
      anchor.setAttribute('href', 'https://www.youtube.com/watch?v=' + video[1])
      anchor.textContent = '在 YouTube 觀看影片'
    } else if (src === 'https://button.like.co/in/embed/gary_chu/button/') {
      anchor.setAttribute('href', 'https://like.co/gary_chu')
      anchor.textContent = 'Gary 的 LikeCoin'
    } else throw new Error('Unknown embed in ' + id)
    frame.replaceWith(anchor)
    changes.push((video ? 'YouTube' : 'LikeCoin') + ' 改為一般連結')
  }
  for (const a of all(root, 'a[href="https://schaoss.github.io/wall-go/"]')) {
    a.setAttribute('href', 'https://wallgo.garyc.fyi/')
    changes.push('Wall Go 改連現行網址')
  }
  const mediaInfo = all(root, 'img').map((img) => ({
    url: img.getAttribute('src') ?? '',
    caption: text(img.closest('figure')?.querySelector('figcaption') ?? null),
    width: Number(img.getAttribute('data-width')),
    height: Number(img.getAttribute('data-height')),
  }))
  // Markdown cannot nest links inside a code span. Keep the link outside.
  for (const anchor of all(root, 'code a[href]')) {
    if (anchor.closest('pre')) continue
    const inline = anchor.parentElement!
    if (inline.childNodes.length !== 1) throw new Error('Ambiguous inline link: ' + id)
    const link = anchor.cloneNode(false) as Element
    const code = doc.createElement('code')
    code.textContent = anchor.textContent
    link.appendChild(code)
    inline.replaceWith(link)
  }
  for (const br of all(root, 'pre br')) br.replaceWith(doc.createTextNode('\n'))
  const code = all(root, 'pre').map((pre) => pre.textContent ?? '')
  const body = markdown(root)
  const labels = mediaInfo.filter((img) => img.caption).map(({ url, caption }) => ({ url, caption }))
  if (!isDeepStrictEqual(figureCaptions(parser.parse(body).children), labels))
    throw new Error('Caption fidelity failed: ' + id)
  const remaining = inspect(body).links
  for (const a of all(root, 'a[href]')) {
    if (a.closest('pre')) continue
    const at = remaining.indexOf(a.getAttribute('href')!)
    if (at === -1) throw new Error('Link fidelity failed: ' + id)
    remaining.splice(at, 1)
  }
  const projectIds = config.projectMap[sourceId] ?? []
  const meta = article.parse({
    version: 1,
    id,
    slug: id,
    title,
    subtitle: subtitle || undefined,
    summary: text(doc.querySelector('.p-summary')) || title,
    publishedAt: sources.map((s) => s.publishedAt).sort()[0],
    status: 'draft',
    rights: 'pending',
    media: 'pending',
    topics: Array.from(new Set(all(doc, '.p-tag').map(text))),
    series,
    sources,
    projectIds,
  })
  return { meta, body, changes, rawHash: digest(raw), code, coverCount: label ? 1 : 0, mediaInfo }
}

const repairs: Record<string, [string, string][]> = {
  '13': [['[音源]()', '09']],
  '16': [['[Web Audio API](DAY15待補)', '15']],
  '29': [
    ['[Scribbletune - 音軌處理](待補)', '26'],
    ['[Wavesurfer.js](待補)', '27'],
    ['[Rythm.js](待補)', '28'],
  ],
}

export function convertAudio(raw: string, label: string): Conversion {
  const { series, source } = lookup('web-audio', label)
  const changes: string[] = []
  const id = 'web-audio-' + label
  const code = inspect(raw).code
  let body = raw.replace(/^# .+(\r?\n|$)/, '').trim()
  if (!raw.startsWith('# ' + source.title + '\n')) changes.push('標題依 iT 目錄補齊或校正')
  for (const [old, target] of repairs[label] ?? []) {
    if (!body.includes(old)) continue
    const { source: entry } = lookup('web-audio', target)
    body = body.replace(old, old.slice(0, old.indexOf('](') + 2) + entry.url + ')')
    changes.push('補上缺漏的系列連結至 ' + target)
  }
  let numbered = 0
  body = body.replace(/^```(\w+)=(\d+|\+)?\r?$/gm, (_, lang, start) => {
    numbered++
    return (
      '```' +
      (lang === 'htmlmixed' ? 'html' : lang) +
      ' lineStart=' +
      (start === '+' ? 'continue' : start || '1')
    )
  })
  if (numbered) changes.push('轉換行號標記 ' + numbered + ' 段')
  body = body.replace(
    /\]\(https:\/\/schaoss\.github\.io\/web-audio(?:\/#\/([\w.-]+)(\?[^)]*)?)?\)/g,
    (_, path, query) => {
      changes.push('更新作品連結並保留參數')
      return '](https://webaudio.garyc.fyi/' + (path ? path + '/' : '') + (query ?? '') + ')'
    },
  )
  const analysis = inspect(body)
  const excerpt = analysis.paragraphs.find((s) => s.length >= 12) ?? source.title
  const summary = clean(excerpt).replace(/^(.{1,130}?[。！？]).*$/u, '$1')
  const meta = article.parse({
    version: 1,
    id,
    slug: id,
    title: source.title,
    summary: summary.length > 160 ? summary.slice(0, 155) + '…' : summary,
    publishedAt: source.publishedAt,
    status: 'draft',
    rights: 'pending',
    media: 'pending',
    topics: ['Web Audio', 'JavaScript'],
    sources: [source],
    series,
    projectIds: ['web-audio'],
    demos: examples(Number(label), analysis.links),
  })
  return { meta, body, changes, rawHash: digest(raw), code, coverCount: 0 }
}
