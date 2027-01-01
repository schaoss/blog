import { siteOrigin as origin } from './address.ts'

export type SeoPost = {
  id: string
  slug: string
  title: string
  summary: string
  publishedAt: string
  updatedAt?: string
  topics: string[]
  status: 'draft' | 'published'
  rights: 'pending' | 'cleared'
  media: 'pending' | 'cleared'
}

const author = 'Gary Chu'
const language = 'zh-Hant-TW'

function checkText(value: string, field: string) {
  // XML 1.0 excludes most controls, lone surrogates, U+FFFE and U+FFFF.
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.test(value)
  ) {
    throw new Error(`Invalid SEO field: ${field}`)
  }
}

function checkDate(value: string, field: string) {
  if (
    typeof value !== 'string' ||
    !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(value)) ||
    new Date(value).toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`Invalid calendar date: ${field}`)
  }
}

function xml(text: string) {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
}

// Only insert serialized, escaped JSON inside a script element.
function jsonLdScript(value: object) {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (char) => '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'),
  )
}

export function websiteScript(siteName: string) {
  checkText(siteName, 'siteName')
  return jsonLdScript({
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: siteName,
    url: origin + '/',
    inLanguage: language,
    author: { '@type': 'Person', name: author, url: 'https://garyc.fyi/' },
  })
}

function pageFor(post: SeoPost, siteName: string) {
  const canonical = `${origin}/posts/${post.slug}/`
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    url: canonical,
    mainEntityOfPage: canonical,
    headline: post.title,
    description: post.summary,
    inLanguage: language,
    author: { '@type': 'Person', name: author, url: 'https://garyc.fyi/' },
    datePublished: post.publishedAt,
    ...(post.updatedAt && { dateModified: post.updatedAt }),
    keywords: [...post.topics],
  }
  return {
    id: post.id,
    slug: post.slug,
    canonical,
    meta: { title: `${post.title}｜${siteName}`, description: post.summary, lang: language, author },
    og: {
      'og:type': 'article',
      'og:url': canonical,
      'og:title': post.title,
      'og:description': post.summary,
      'og:site_name': siteName,
      'og:locale': 'zh_TW',
    },
    jsonLd,
    jsonLdScript: jsonLdScript(jsonLd),
  }
}

export function buildSeo(posts: readonly SeoPost[], siteName: string) {
  checkText(siteName, 'siteName')
  const ids = new Set<string>()
  const slugs = new Set<string>()
  for (const post of posts) {
    if (post.status !== 'published' || post.rights !== 'cleared' || post.media !== 'cleared') {
      throw new Error('SEO requires published posts with cleared rights and media')
    }
    checkText(post.id, 'id')
    if (typeof post.slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(post.slug)) {
      throw new Error('Invalid SEO slug')
    }
    if (ids.has(post.id) || slugs.has(post.slug)) throw new Error('Duplicate SEO id or slug')
    ids.add(post.id)
    slugs.add(post.slug)
    checkText(post.title, 'title')
    checkText(post.summary, 'summary')
    if (!Array.isArray(post.topics)) throw new Error('Invalid SEO topics')
    for (const topic of post.topics) checkText(topic, 'topic')
    checkDate(post.publishedAt, 'publishedAt')
    if (post.updatedAt !== undefined) {
      checkDate(post.updatedAt, 'updatedAt')
      if (post.updatedAt < post.publishedAt) throw new Error('updatedAt precedes publishedAt')
    }
  }

  const pages = posts.map((post) => pageFor(post, siteName))
  const items = pages
    .toSorted((a, b) => b.jsonLd.datePublished.localeCompare(a.jsonLd.datePublished))
    .map(({ id, canonical, jsonLd }) => {
      // RSS requires a timestamp. Use the start of the published day in Taiwan.
      const pubDate = new Date(`${jsonLd.datePublished}T00:00:00+08:00`).toUTCString()
      // RSS readers may parse the XML-decoded description as HTML.
      const description = xml(xml(jsonLd.description))
      return `    <item>
      <title>${xml(jsonLd.headline)}</title>
      <link>${canonical}</link>
      <guid isPermaLink="false">${xml(id)}</guid>
      <pubDate>${pubDate}</pubDate>
      <description>${description}</description>
    </item>`
    })
  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(siteName)}</title>
    <link>${origin}/</link>
    <description>${xml(siteName)} 的最新文章</description>
    <language>${language}</language>
    <atom:link href="${origin}/rss.xml" rel="self" type="application/rss+xml"/>
${items.join('\n')}
  </channel>
</rss>
`
  const urls = pages.map(
    ({ canonical, jsonLd }) =>
      `  <url><loc>${canonical}</loc><lastmod>${jsonLd.dateModified ?? jsonLd.datePublished}</lastmod></url>`,
  )
  const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join('\n')}
</urlset>
`
  const robots = `User-agent: *\nAllow: /\nSitemap: ${origin}/sitemap.xml\n`
  return { pages, rss, sitemap, robots }
}
