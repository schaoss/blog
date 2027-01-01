import type { Nodes, Paragraph } from 'mdast'
import { toString } from 'mdast-util-to-string'
import { visit } from 'unist-util-visit'

// A figure owns one standalone image, optionally wrapped in a single link.
// Inline images (e.g. formulae) and the surrounding text stay in their paragraph.
export function figureImage(node: Nodes) {
  if (node.type !== 'paragraph' || node.children.length !== 1) return
  const item = node.children[0]
  if (item.type === 'image') return item
  if (item.type === 'link' && item.children.length === 1 && item.children[0].type === 'image')
    return item.children[0]
}

// Keep the inline AST intact so attribution, emphasis and code pass through the usual renderer.
export function caption(node?: Nodes): Paragraph | undefined {
  if (node?.type !== 'paragraph') return
  const [first, ...rest] = node.children
  if (first?.type !== 'text' || !first.value.startsWith(': ')) return
  visit(node, 'image', () => {
    throw new Error('An image cannot be a caption')
  })
  return { type: 'paragraph', children: [{ ...first, value: first.value.slice(2) }, ...rest] }
}

export function figureCaptions(blocks: Nodes[]) {
  return blocks.flatMap((node, index) => {
    const image = figureImage(node)
    if (!image) return []
    const label = caption(blocks[index + 1])
    return label ? [{ url: image.url, caption: toString(label).replace(/\s+/gu, ' ').trim() }] : []
  })
}
