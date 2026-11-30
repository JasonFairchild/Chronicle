// Prints each problem `checkCitations` finds among the repo's citations, and fails if there is one.
import { checkCitations } from './check.ts'
import { readGitHead, readRepo } from './repo.ts'

const files = readRepo()
const report = checkCitations(files, readGitHead())
for (const p of report.problems) console.error(`${p.file}:${p.start.line}  ${p.kind}: ${p.detail}`)
console.log(`${report.citations} citations, ${report.problems.length} problems`)
process.exit(report.problems.length ? 1 : 0)
