// What npm run citations fails before each commit, and the editor shows but for what's read
// against HEAD: citations that dangle or drift, ids used twice or cited nowhere, and names changed
// under code spans.
import { type Span } from './comments.ts'
import { type Declaration, fileDeclarations } from './declarations.ts'
import {
  type Doc,
  docNames,
  findTarget,
  foundIn,
  isCode,
  readDocs,
  resolvedCitations,
  spansIn,
  type Target,
} from './found.ts'
import { byNameOf, declarationsByName, linkedPath, naming } from './naming.ts'

/** A problem the check reports, spanning the citation or lead it's about, so an editor can mark it. */
interface Problem extends Span {
  kind:
    | 'dangling'
    | 'stale number'
    | 'missing number'
    | 'cited twice'
    | 'duplicate id'
    | 'uncited id'
    | 'prose citation'
    | 'no id'
    | 'ambiguous'
    | 'name gone'
    | 'name captured'
  file: string
  detail: string
}

export interface Report {
  citations: number
  problems: Problem[]
}

/** Each id no citation lands on, in any form, so a rule's last citation going is reviewed. */
function uncitedIds(docs: Map<string, Doc>, cited: Set<Target>): Problem[] {
  return [...docs.values()].flatMap(({ path, targets }) =>
    targets
      .filter((t) => t.id && !cited.has(t))
      .map((t) => ({
        kind: 'uncited id' as const,
        file: path,
        start: t.lead.start,
        end: { ...t.lead.start, column: t.lead.start.column + `<a id="${t.id}"></a>`.length },
        detail: `${t.id} is cited nowhere`,
      })),
  )
}

/** A declaration as a problem names it: `Container.name in path`. */
const described = (d: Declaration) =>
  `${d.container ? `${d.container}.` : ''}${d.name} in ${d.path}`

/**
 * Each code span its file held at HEAD whose name changed under it: one that named a declaration or a
 * citable file there and doesn't now, or one that named nothing and now names an export by its name
 * alone, so a change to the code can't unlink a doc's name, or link one, unseen. A span new to its
 * file is trusted, as its writer just wrote it.
 */
function changedNames(files: Map<string, string>, gitHead: Map<string, string>, names: string[]) {
  const byName = declarationsByName(files, names)
  // Parsed apart from the cache, which keeps one text a path and would churn between the two.
  const headByName = byNameOf(
    [...gitHead].flatMap(([path, text]) => fileDeclarations(path, text) ?? []),
  )
  const headPaths = new Set(gitHead.keys())
  const paths = new Set(files.keys())
  const problems: Problem[] = []
  for (const [path, text] of files) {
    const head = gitHead.get(path) ?? ''
    // Per span, not per line: a doc's paragraph is one line, so one edit would trust all of it.
    const held = head === text ? undefined : new Set(spansIn(path, head))
    for (const { text: span, start, end } of foundIn(path, text, names).codeSpans) {
      if (held && !held.has(span)) continue
      const report = (kind: Problem['kind'], detail: string) =>
        problems.push({ kind, file: path, start, end, detail: `\`${span}\` ${detail}` })
      const gone = (was: string, now: string) =>
        report('name gone', `named ${was} at HEAD, and ${now}`)
      const was = naming(span, path, headByName)
      const now = naming(span, path, byName)
      const d = was?.declaration
      const taken = now?.byExportAlone && now.declaration
      if (taken && !d && !was?.ambiguous.length)
        report('name captured', `named nothing at HEAD, and now names ${described(taken)}`)
      if (d) {
        const named = described(d)
        if (now?.ambiguous.length) gone(named, 'could name several now')
        else if (!now?.declaration) gone(named, 'names nothing now')
        // Its prefix gone, the member still links, as a call site's, to whichever export has its name.
        else if (!was.prefixIsVariable && now.prefixIsVariable)
          gone(named, `\`${span.split('.')[0]}\` names nothing now`)
      }
      const wasFile = linkedPath(span, headPaths)
      const several = [...paths].some((p) => p.endsWith(`/${span}`))
      if (wasFile && !linkedPath(span, paths))
        gone(wasFile, several ? 'could name several now' : 'names nothing now')
    }
  }
  return problems
}

/**
 * Every citation's problems across a repo.
 *
 * @param files Each citable file's text, by its relative `/`-separated path.
 * @param gitHead Each file's text as committed at git HEAD, by path: what tells a short citation a
 * renumber of points left behind, or a code span a change to the code left behind.
 */
export function checkCitations(
  files: Map<string, string>,
  gitHead = new Map<string, string>(),
): Report {
  const docs = readDocs(files)
  const gitHeadDocs = readDocs(gitHead)
  const report: Report = { citations: 0, problems: [] }
  const cited = new Set<Target>()

  for (const { path, targets } of docs.values()) {
    const seen = new Map<string, number>()
    for (const t of targets.filter((t) => t.id)) {
      const first = seen.get(t.id!)
      if (first)
        report.problems.push({
          kind: 'duplicate id',
          file: path,
          ...t.lead,
          detail: `${t.id}, also on line ${first}`,
        })
      else seen.set(t.id!, t.line)
    }
  }

  for (const [path, text] of files) {
    const lines = text.split(/\r?\n/)
    const gitHeadLines = new Set(gitHead.get(path)?.split(/\r?\n/))
    const landed = new Map<string, number>()
    for (const c of resolvedCitations(path, text, docs)) {
      report.citations++
      if (c.target) cited.add(c.target)
      const problem = (kind: Problem['kind'], detail: string) => ({
        kind,
        file: path,
        start: c.start,
        end: c.end,
        detail,
      })
      const { target } = c
      if (c.shortUnresolved) {
        report.problems.push(
          problem('dangling', `${c.raw}, with no one other doc cited in its paragraph`),
        )
        continue
      }
      if (c.form === 'prose') {
        const form = target?.id ? `: cite as ${c.doc}#${target.id}` : ''
        report.problems.push(problem('prose citation', c.raw + form))
        continue
      }
      // A changed line is trusted, since a renumber rewrites the numbers it cites in the same diff.
      const was =
        c.form === 'short' && gitHeadLines.has(lines[c.start.line - 1])
          ? findTarget(c, gitHeadDocs.get(c.doc)?.targets ?? [])?.id
          : undefined
      if (was) {
        const now = docs.get(c.doc)?.targets.find((t) => t.id === was)
        if (now?.number !== c.number) {
          if (now) cited.add(now) // The rule it meant, not the one that took its number.
          const at = !now ? 'gone' : now.number ? `§${now.number}` : 'unnumbered'
          report.problems.push(problem('stale number', `${c.raw} was ${was} at HEAD, now ${at}`))
          continue
        }
      }
      if (!target) {
        report.problems.push(problem('dangling', c.raw))
        continue
      }
      if (c.alsoIn?.length) {
        const docs = c.alsoIn.join(' and ')
        const detail = `${c.raw} is also in ${docs}, cited beside it: cite the one meant by id`
        report.problems.push(problem('ambiguous', detail))
        continue
      }
      if (c.form === 'short' && !target.id)
        report.problems.push(problem('no id', `${c.raw} lands on a target with no id`))
      if (c.shownNumber && c.shownNumber !== target.number)
        report.problems.push(
          problem(
            'stale number',
            `${c.raw} shows §${c.shownNumber}, lands on §${target.number ?? '(none)'}`,
          ),
        )
      if (c.fragment && !c.shownNumber && target.number)
        report.problems.push(problem('missing number', `${c.raw} lands on §${target.number}`))
      if (!isCode(path) || c.inDocComment) continue
      const key = `${c.doc}:${target.line}`
      const first = landed.get(key)
      if (first) report.problems.push(problem('cited twice', `${c.raw}, also on line ${first}`))
      else landed.set(key, c.start.line)
    }
  }
  report.problems.push(...uncitedIds(docs, cited))
  report.problems.push(...changedNames(files, gitHead, docNames(docs.keys())))
  return report
}
