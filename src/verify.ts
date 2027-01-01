import { verifyArchive } from './archive.ts'
import { readRelease } from './release.ts'
import { verifyMedia } from './media.ts'

if (process.argv.includes('--archive')) console.log(verifyArchive())
if (process.argv.includes('--media')) {
  const result = verifyMedia()
  console.log(result)
  if (result.missing) process.exitCode = 1
}
const { catalog } = readRelease()
console.log({
  published: catalog.posts.length,
  search: catalog.search.length,
  series: catalog.collections.length,
  works: catalog.works.length,
})
