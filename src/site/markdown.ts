import type { Nodes } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { inspect, localFile, parser } from '../content.ts'
import { caption, figureImage } from '../figures.ts'

export const esc = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
export { localFile }
export type MediaEntry = { src: string; width: number; height: number; poster?: string } | null
export type Media = Map<string, MediaEntry>

export function markdown(body: string, media: Media, paths: Map<string, string>) {
  const scan = inspect(body)
  if (scan.errors.length) throw new Error('Invalid Markdown')
  const tree = parser.parse(body)
  const headings: { id: string; label: string }[] = []
  const levels = tree.children.flatMap((n) => (n.type === 'heading' ? [n.depth] : []))
  const first = Math.min(...levels)
  let firstImage = true
  function blocks(nodes: Nodes[]) {
    let out = ''
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i]
      if (node.type !== 'paragraph' || !figureImage(node)) {
        out += render(node)
        continue
      }
      const label = caption(nodes[i + 1])
      out += '<figure>' + render(node.children[0])
      if (label) {
        out += '<figcaption>' + label.children.map(render).join('') + '</figcaption>'
        i++
      }
      out += '</figure>'
    }
    return out
  }
  function render(n: Nodes): string {
    const children = () => ('children' in n ? n.children.map(render).join('') : '')
    switch (n.type) {
      case 'root':
        return blocks(n.children)
      case 'text':
        return esc(n.value)
      case 'paragraph':
        return '<p>' + children() + '</p>'
      case 'strong':
        return '<strong>' + children() + '</strong>'
      case 'emphasis':
        return '<em>' + children() + '</em>'
      case 'delete':
        return '<del>' + children() + '</del>'
      case 'break':
        return '<br>'
      case 'thematicBreak':
        return '<hr>'
      case 'blockquote': {
        // Keep the historical byline without turning it into two article sections.
        const [label, name, ...rest] = n.children
        if (
          n === tree.children.at(-1) &&
          label?.type === 'heading' &&
          name?.type === 'heading' &&
          toString(label) === '筆者' &&
          /^Gary( Chu)?$/.test(toString(name))
        ) {
          return (
            '<details class="bio"><summary>當年的自我介紹 · ' +
            esc(toString(name)) +
            '</summary>' +
            blocks(rest) +
            '</details>'
          )
        }
        return '<blockquote>' + blocks(n.children) + '</blockquote>'
      }
      case 'list':
        return n.ordered ? `<ol start="${n.start ?? 1}">${children()}</ol>` : '<ul>' + children() + '</ul>'
      case 'listItem':
        return '<li>' + (n.checked == null ? '' : n.checked ? '☑ ' : '☐ ') + blocks(n.children) + '</li>'
      case 'heading': {
        const level = Number.isFinite(first) ? Math.min(6, Math.max(2, n.depth - first + 2)) : 2
        const id = 'part-' + (headings.length + 1)
        headings.push({ id, label: toString(n) })
        return `<h${level} id="${id}">${children()}</h${level}>`
      }
      case 'inlineCode':
        return '<code>' + esc(n.value) + '</code>'
      case 'code':
        return `<div class="snippet"><div><span>${esc(n.lang || 'Code')}</span><button type="button" data-copy hidden>複製程式碼</button></div><pre tabindex="0"><code>${esc(n.value)}</code></pre></div>`
      case 'link':
        return `<a href="${esc(paths.get(n.url) ?? n.url)}" rel="noreferrer">${children() || esc(n.url)}</a>`
      case 'image': {
        const file = media.get(n.url)
        const alt = esc(n.alt || '')
        if (file === null)
          return '<span class="omitted">暫不載入此圖' + (alt ? ' · ' + alt : '') + '</span>'
        if (
          !file ||
          !localFile.test(file.src) ||
          !alt ||
          !Number.isSafeInteger(file.width) ||
          !Number.isSafeInteger(file.height)
        )
          throw new Error('Unknown image or missing alt')
        const { src, width, height, poster } = file
        if (poster !== undefined && (!src.endsWith('.gif') || !/^\/assets\/still-[a-f0-9]{64}\.webp$/.test(poster)))
          throw new Error('Invalid animation poster')
        const loading = firstImage ? 'eager' : 'lazy'
        firstImage = false
        const inline = width <= 64 && height <= 40 ? ' class="inline-image"' : ''
        const image = (path: string) =>
          `<img${inline} loading="${loading}" width="${width}" height="${height}" src="${path}" alt="${alt}">`
        // Place playback controls outside linked thumbnails. Private proofs may lack a poster.
        if (src.endsWith('.gif'))
          return `<span class="animation" data-src="${src}" data-description="${alt}">${poster ? image(poster) : alt}</span>`
        return image(src)
      }
      case 'table':
        return `<div class="table" tabindex="0"><table>${n.children.map((row, i) => '<tr>' + row.children.map((cell) => (i ? '<td>' + render(cell) + '</td>' : '<th scope="col">' + render(cell) + '</th>')).join('') + '</tr>').join('')}</table></div>`
      case 'tableCell':
        return children()
      case 'definition':
        return ''
      default:
        throw new Error('Unsupported Markdown node: ' + n.type)
    }
  }
  const html = render(tree)
  return { html, headings }
}
