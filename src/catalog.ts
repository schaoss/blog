import { z } from 'zod'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { key, seriesKey, type Article, type Source } from './content.ts'


function local(name: string, fallback: unknown): unknown {
  const path = new URL('../data/' + name, import.meta.url)
  if (!existsSync(path)) return fallback
  const file = lstatSync(path)
  if (!file.isFile() || file.size > 1_000_000) throw new Error('Invalid local mapping')
  return JSON.parse(readFileSync(path, 'utf8'))
}

// Only reviewed, exact destinations may override imported Markdown links.
const replacement = z.union([
  z.url({ protocol: /^https$/ }).refine((href) => {
    const url = URL.parse(href)
    return url && !url.username && !url.password && !/[\s()<>"\\]/.test(href)
  }),
  z.string().regex(/^\/posts\/[a-z0-9-]+\/$/),
])
export const externalRepairs = new Map(
  Object.entries(z.record(z.httpUrl(), replacement.nullable()).parse(local('external-links.local.json', {}))),
)

export const entries = z
  .array(
    z.strictObject({
      series: seriesKey,
      order: z.int().positive(),
      label: z.string(),
      title: z.string(),
      publishedAt: z.iso.date(),
      sourceId: z.string().regex(/^\d{8}$/),
    }),
  )
  .parse(local('ithome.json', local('web-audio.json', [])))

export function lookup(key: (typeof entries)[number]['series'], label: string) {
  const entry = entries.find((s) => s.series === key && s.label === label)
  if (!entry) throw new Error('Missing series entry ' + key + ' ' + label)
  const { sourceId, title, publishedAt, order } = entry
  const source: Source = {
    platform: 'ithome',
    sourceId,
    title,
    publishedAt,
    url: 'https://ithelp.ithome.com.tw/articles/' + sourceId,
  }
  return { source, series: { key, order, label } }
}

export function checkCatalog(meta: Article) {
  const entry = entries.find((e) =>
    meta.sources.some((s) => s.platform === 'ithome' && s.sourceId === e.sourceId),
  )
  if (!entry && !meta.series && !meta.sources.some((s) => s.platform === 'ithome')) return
  if (
    !entry ||
    entry.series !== meta.series?.key ||
    entry.order !== meta.series.order ||
    entry.label !== meta.series.label ||
    !meta.sources.some(
      (s) =>
        s.platform === 'ithome' &&
        s.sourceId === entry.sourceId &&
        s.publishedAt === entry.publishedAt &&
        s.title === entry.title,
    )
  )
    throw new Error('Series metadata differs from catalog: ' + meta.id)
}

// Explicit matches preserve alternate drafts without publishing the old doc/ tree.
export const legacy = z.strictObject({
  independent: z.record(z.string().regex(/^[a-f0-9]{1,16}$/), z.union([
    z.tuple([key]), z.tuple([key, z.string().regex(/^[a-z0-9_-]+$/)]),
  ])),
  projectMap: z.record(z.string(), z.array(key)),
  book: z.string().min(1).optional(),
  offer: z.url().optional(),
  cover: z.string().min(1).optional(),
}).parse(local('import.local.json', { independent: {}, projectMap: {} }))
export const { independent } = legacy

// Snapshot of web-audio/src/lib/demos.ts. No runtime import of third-party code.
const demos: [string, string, number[]][] = [
  ['web-audio-api', '振盪器與濾波器', [2, 3]],
  ['guitar-tuner', '吉他定音器', [4, 5]],
  ['stereo-panner-node', '左右聲道', [6]],
  ['panner-node', '空間音效', [7]],
  ['source', '切換音源', [8, 9]],
  ['analyser', '即時頻譜', [10]],
  ['guitar-tuner-2.0', '麥克風吉他調音器', [11, 12]],
  ['voice-changer', '即時變聲器', [13, 14]],
  ['tone', '合成器與和弦', [16, 17, 18, 19, 20]],
  ['sequencer', '鼓組與旋律音序器', [21, 22, 23]],
  ['wave-surfer', '音檔波形播放器', [27]],
]
export function examples(day: number, links: string[]): Article['demos'] {
  return demos
    .filter(([, , days]) => days.includes(day))
    .map(([path, name]) => {
      const home = 'https://webaudio.garyc.fyi/' + path + '/'
      const url = links.find((u) => u.startsWith(home + '?')) ?? home
      return {
        name,
        url,
        needs: day >= 9 && day <= 14 ? ['microphone'] : [6, 7].includes(day) ? ['headphones'] : [],
      }
    })
}
