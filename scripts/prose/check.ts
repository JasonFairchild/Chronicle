// What npm run citations fails before each commit, and the editor shows but for what's read
// against HEAD: citations that dangle or drift, ids used twice or cited nowhere, links that open
// nothing, and names changed under code spans; and the links and ids it counts.
import { posix } from 'node:path'

import { type Span } from './comments.ts'
import { type Declaration, fileDeclarations } from './declarations.ts'
import {
  type Doc,
  docNames,
  findTarget,
  foundIn,
  isCode,
  type Link,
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
    | 'broken link'
  file: string
  detail: string
}

/**
 * Each link the editor underlines, or VS Code does in Markdown, and each id, by kind, each as
 * `file: text`, so two trees' can be compared.
 */
export interface Linked {
  citations: string[]
  links: string[]
  /** Code spans naming a repo file. */
  files: string[]
  /** Code spans naming a declaration. */
  declarations: string[]
  /** Each as `DOC.md#id`, as cited, so one is named when it comes or goes, not when it moves. */
  ids: string[]
}

/** @param paths Every file in the repo, which a code span can name. */
export function linked(files: Map<string, string>, paths: Iterable<string>): Linked {
  const docs = readDocs(files)
  const names = docNames([...docs.values()].map((d) => d.path))
  const byName = declarationsByName(files, names)
  const all = new Set(paths)
  const ids = [...docs].flatMap(([key, d]) =>
    d.targets.filter((t) => t.id).map((t) => `${key}#${t.id}`),
  )
  const found: Linked = { citations: [], links: [], files: [], declarations: [], ids }
  for (const [path, text] of files) {
    const { citations, links, codeSpans } = foundIn(path, text, names)
    found.citations.push(...citations.map((c) => `${path}: ${c.raw}`))
    found.links.push(...links.map((l) => `${path}: ${l.to}`))
    for (const { text: span } of codeSpans) {
      if (linkedPath(span, all)) found.files.push(`${path}: ${span}`)
      if (naming(span, path, byName)?.declaration) found.declarations.push(`${path}: ${span}`)
    }
  }
  return found
}

/** Each of `from` left once each of `taken` has removed one equal to it. */
function without(from: string[], taken: string[]) {
  const left = new Map<string, number>()
  for (const k of taken) left.set(k, (left.get(k) ?? 0) + 1)
  return from.filter((k) => {
    const n = left.get(k) ?? 0
    left.set(k, n - 1)
    return n <= 0
  })
}

/**
 * How many of each kind came and went between two trees, as `kind +2 -1`, ids by name too. A link
 * moved to another file is one of each, so a move shows though its total doesn't change.
 */
export function linkChanges(before: Linked, now: Linked): string[] {
  return (Object.keys(now) as (keyof Linked)[]).flatMap((kind) => {
    const added = without(now[kind], before[kind])
    const removed = without(before[kind], now[kind])
    if (!added.length && !removed.length) return []
    const counted = [added.length && `+${added.length}`, removed.length && `-${removed.length}`]
    const named = [...removed.map((id) => `gone ${id}`), ...added.map((id) => `new ${id}`)]
    const names = kind === 'ids' ? ` (${named.join(', ')})` : ''
    return [`${kind} ${counted.filter(Boolean).join(' ')}${names}`]
  })
}

/** A link's path as a reader opens it, or as written where a stray `%` would throw. */
function decoded(path: string) {
  try {
    return decodeURI(path)
  } catch {
    return path
  }
}

/**
 * Each Markdown link to a path the repo doesn't hold, read from its file's folder, or the root's
 * with a leading `/`. A web link isn't opened, nor a fragment checked, as nothing here reads slugs.
 */
function brokenLinks(links: Link[], paths: Set<string>): Problem[] {
  const folders = new Set<string>()
  for (const path of paths)
    for (let dir = posix.dirname(path); dir !== '.'; dir = posix.dirname(dir)) folders.add(dir)
  return links.flatMap(({ file, to, start, end }) => {
    if (/^[a-z][\w+.-]*:/i.test(to)) return []
    const written = decoded(to.replace(/[#?].*$/, ''))
    if (!written) return []
    const from = written.startsWith('/') ? '.' : posix.dirname(file)
    const path = posix.join(from, written).replace(/\/$/, '')
    if (paths.has(path) || folders.has(path)) return []
    return [{ kind: 'broken link' as const, file, start, end, detail: `${to} opens nothing` }]
  })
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
function changedNames(
  files: Map<string, string>,
  gitHead: Map<string, string>,
  names: string[],
  byName: Map<string, Declaration[]>,
  paths: Set<string>,
) {
  // Parsed apart from the cache, which keeps one text a path and would churn between the two.
  const headByName = byNameOf(
    [...gitHead].flatMap(([path, text]) => fileDeclarations(path, text) ?? []),
  )
  const headPaths = new Set(gitHead.keys())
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
 * Every citation's and link's problems across a repo.
 *
 * @param files Each citable file's text, by its relative `/`-separated path.
 * @param gitHead Each file's text as committed at git HEAD, by path: what tells a short citation a
 * renumber of points left behind, or a code span a change to the code left behind.
 * @param paths Every file in the repo, by the same paths, which a code span or a link can name.
 */
export function checkCitations(
  files: Map<string, string>,
  gitHead = new Map<string, string>(),
  paths: Iterable<string>,
): Problem[] {
  const docs = readDocs(files)
  const gitHeadDocs = readDocs(gitHead)
  const names = docNames([...docs.values()].map((d) => d.path))
  const byName = declarationsByName(files, names)
  const all = new Set(paths)
  const problems: Problem[] = []
  const cited = new Set<Target>()

  for (const { path, targets } of docs.values()) {
    const seen = new Map<string, number>()
    for (const t of targets.filter((t) => t.id)) {
      const first = seen.get(t.id!)
      if (first)
        problems.push({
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
    problems.push(...brokenLinks(foundIn(path, text, names).links, all))
    for (const c of resolvedCitations(path, text, docs)) {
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
        problems.push(problem('dangling', `${c.raw}, with no one other doc cited in its paragraph`))
        continue
      }
      if (c.form === 'prose') {
        const form = target?.id ? `: cite as ${c.doc}#${target.id}` : ''
        problems.push(problem('prose citation', c.raw + form))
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
          problems.push(problem('stale number', `${c.raw} was ${was} at HEAD, now ${at}`))
          continue
        }
      }
      if (!target) {
        problems.push(problem('dangling', c.raw))
        continue
      }
      if (c.alsoIn?.length) {
        const docs = c.alsoIn.join(' and ')
        const detail = `${c.raw} is also in ${docs}, cited beside it: cite the one meant by id`
        problems.push(problem('ambiguous', detail))
        continue
      }
      if (c.form === 'short' && !target.id)
        problems.push(problem('no id', `${c.raw} lands on a target with no id`))
      if (c.shownNumber && c.shownNumber !== target.number)
        problems.push(
          problem(
            'stale number',
            `${c.raw} shows §${c.shownNumber}, lands on §${target.number ?? '(none)'}`,
          ),
        )
      if (c.fragment && !c.shownNumber && target.number)
        problems.push(problem('missing number', `${c.raw} lands on §${target.number}`))
      if (!isCode(path) || c.inDocComment) continue
      const key = `${c.doc}:${target.line}`
      const first = landed.get(key)
      if (first) problems.push(problem('cited twice', `${c.raw}, also on line ${first}`))
      else landed.set(key, c.start.line)
    }
  }
  problems.push(...uncitedIds(docs, cited))
  problems.push(...changedNames(files, gitHead, names, byName, all))
  return problems
}
