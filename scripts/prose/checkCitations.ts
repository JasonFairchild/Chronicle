// Prints each problem `checkCitations` finds, failing on any, then how many links of each kind and
// ids the repo holds, and how many came and went since the index, the change `git diff` measures.
import { checkCitations, linkChanges, linked } from './check.ts'
import { corpusOf } from './found.ts'
import { listRepo, readGit, readRepo } from './repo.ts'

const paths = listRepo()
const repo = corpusOf(readRepo('.', paths), paths)
const problems = checkCitations(repo, corpusOf(readGit('HEAD').texts))
for (const p of problems) console.error(`${p.file}:${p.start.line}  ${p.kind}: ${p.detail}`)
const now = linked(repo)
const index = readGit('index')
const changes = linkChanges(linked(corpusOf(index.texts, index.paths)), now)
const { citations, links, files, declarations, ids } = now
const total = citations.length + links.length + files.length + declarations.length
console.log(
  `${total} linked (citations ${citations.length}, links ${links.length}, files ${files.length}, ` +
    `declarations ${declarations.length}), ids ${ids.length}, problems ${problems.length}` +
    (changes.length ? `; changed: ${changes.join(', ')}` : ''),
)
process.exit(problems.length ? 1 : 0)
