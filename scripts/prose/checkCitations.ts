// Prints each problem `checkCitations` finds, failing on any, then how many links of each kind and
// ids the repo holds, and how many came and went since the index, the change `git diff` measures.
import { checkCitations, linkChanges, linked } from './check.ts'
import { listRepo, readGit, readRepo } from './repo.ts'

const paths = listRepo()
const repo = readRepo('.', paths)
const problems = checkCitations(repo, readGit('HEAD').files, paths)
for (const p of problems) console.error(`${p.file}:${p.start.line}  ${p.kind}: ${p.detail}`)
const now = linked(repo, paths)
const index = readGit('index')
const changes = linkChanges(linked(index.files, index.paths), now)
const { citations, links, files, declarations, ids } = now
const total = citations.length + links.length + files.length + declarations.length
console.log(
  `${total} linked (citations ${citations.length}, links ${links.length}, files ${files.length}, ` +
    `declarations ${declarations.length}), ids ${ids.length}, problems ${problems.length}` +
    (changes.length ? `; changed: ${changes.join(', ')}` : ''),
)
process.exit(problems.length ? 1 : 0)
