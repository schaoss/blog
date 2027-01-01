import { compileArchive, saveArchive } from './archive.ts'
const [, , medium, audio = '../web-audio'] = process.argv
if (!medium) throw new Error('Usage: npm run import -- <medium export directory> [web-audio repo]')
const { files, totals } = compileArchive(medium, audio)
console.log(saveArchive(files), { sourceTotalsBeforeReview: totals })
