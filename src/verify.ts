import { archiveDir, verifyArchive } from './archive.ts'
import { proofReviews } from './proof.ts'
import { readRelease } from './release.ts'
import { verifyMedia } from './media.ts'

if (process.argv.includes('--archive')) {
  const checks = verifyArchive()
  const proofs = proofReviews(archiveDir)
  console.log({ ...checks, proofPosts: proofs.length, proofImages: proofs.flatMap((p) => p.images).length })
}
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
