import { visit } from 'unist-util-visit'
import { inspect, localFile, parsePost, parser } from './content.ts'

// Preview and production share this parser. The release loader checks the raw digest first.
export function parseLibraryPost(raw: string, name: string) {
  const post = parsePost(raw)
  const { meta, body } = post
  if (
    name !== meta.id + '.md' ||
    meta.series?.key === 'frontend-30' ||
    meta.id.startsWith('frontend-30-') ||
    meta.slug.startsWith('frontend-30-') ||
    meta.title.startsWith('前端三十')
  )
    throw new Error('Unexpected library article: ' + name)

  // Normalize only parsed image destinations, never examples in code fences.
  const offsets: number[] = []
  const images = new Set<string>()
  visit(parser.parse(body), 'image', ({ url, alt, position }) => {
    const src = url.slice(2)
    const end = position?.end.offset
    if (
      !url.startsWith('../media/') || !localFile.test(src) || !alt?.trim() ||
      end === undefined || !body.slice(0, end).endsWith('](' + url + ')')
    )
      throw new Error('Invalid library image: ' + name)
    offsets.push(end - 1 - url.length)
    images.add(src.slice('/media/'.length))
  })
  for (const i of offsets.reverse()) post.body = post.body.slice(0, i) + post.body.slice(i + 2)
  if (inspect(post.body).errors.length) throw new Error('Invalid article: ' + name)
  return { post, images }
}
