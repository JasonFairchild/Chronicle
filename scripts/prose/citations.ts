// Finds and resolves the citations between docs, skills and code comments, and the repo files
// and declarations their code spans name.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, extname, join } from 'node:path'

import { type Comment, fileComments, type Place, placeAt } from './comments.ts'
import { type Declaration, fileDeclarations } from './declarations.ts'

export type { Place }

/** Anything a citation can land on, cited or not: a heading, or a rule with an id or a number. */
interface Target {
  /** `4` or `5.2`, from a numbered heading or rule. */
  number?: string
  id?: string
  line: number
  /** Last line of the section or bullet, inclusive. */
  endLine: number
  /** Where its lead starts on its line, past a heading's marks or a rule's bullet. */
  leadStart: number
  /** Where its lead ends on its line: a heading's whole line, or a rule's id and bold. */
  leadEnd: number
  /** A heading's level, the title's being 1; a rule has none. */
  level?: number
}

/** A doc or skill file, under the name citations give it. */
interface Doc {
  path: string
  text: string
  targets: Target[]
}

interface Citation extends Place {
  file: string
  /** Just past its last character. */
  end: Place
  /** A doc's bare name (`TESTING.md`), or a skill file's repo path. */
  doc: string
  number?: string
  fragment?: string
  /**
   * `id` is a link or a plain `DOC.md#id`; `prose`, another doc named with a `§N` or a quoted title,
   * which the check fails; `short`, a `§N` alone, naming no doc.
   */
  form: 'id' | 'prose' | 'short'
  /** The `§N` a link or a plain `DOC.md#id (§N)` shows, which must match where its fragment lands. */
  shownNumber?: string
  /** In a `/** *\/` note, which is read on hover away from the file, so may repeat a citation. */
  inHoverNote: boolean
  raw: string
  /** What it lands on, once resolved. */
  target?: Target
  /** A short citation in a doc without numbers, beside no other doc or several, so naming none. */
  shortUnresolved?: boolean
  /** For a short citation in a doc with numbers, the other docs beside it with its number too. */
  alsoIn?: string[]
}

/** Text a file's citations can be in, with a way back from an offset to its place in the file. */
interface Passage {
  text: string
  placeAt: (offset: number) => Place
  hoverNote: boolean
}

/** A problem the check reports, spanning the citation or lead it's about, so an editor can mark it. */
export interface Problem extends Span {
  kind:
    | 'dangling'
    | 'stale number'
    | 'missing number'
    | 'cited twice'
    | 'duplicate id'
    | 'prose citation'
    | 'no id'
    | 'ambiguous'
    | 'name gone'
  file: string
  detail: string
}

export interface Report {
  citations: number
  problems: Problem[]
}

const codeExtensions = new Set(['.ts', '.vue', '.js', '.css', '.jsonc'])
/** Whether a file can hold a citation or be cited. */
export const citable = (path: string) =>
  extname(path) === '.md' || codeExtensions.has(extname(path))
const skillFile = String.raw`\.claude/skills/[\w-]+/[\w.-]+\.md`

/** A doc's bare name, or a skill file's repo path, which is how citations name it. */
function docKey(path: string): string | undefined {
  if (/^(docs\/)?[A-Z_]+\.md$/.test(path)) return basename(path)
  if (new RegExp(`^${skillFile}$`).test(path)) return path
  return undefined
}

/** A doc's headings, ids and numbered rules, each with the lines it spans. */
function targets(text: string): Target[] {
  const lines = text.split(/\r?\n/)
  const found: Target[] = []
  let fence = false
  lines.forEach((line, i) => {
    if (line.startsWith('```')) fence = !fence
    if (fence) return
    const leadStart = /^\s*(?:#{1,6}\s+|[-*]\s+|\d+\.\s+)?/.exec(line)![0].length
    const heading = /^(#{1,6})\s+(?:<a id="([^"]+)"><\/a>)?(?:(\d+(?:\.\d+)*)\.?\s)?/.exec(line)
    if (heading) {
      const [, marks, id, number] = heading
      const level = marks.length
      const leadEnd = line.length
      found.push({ id, number, line: i + 1, endLine: lines.length, leadStart, leadEnd, level })
      return
    }
    const rule =
      /^\s*(?:[-*]\s+|\d+\.\s+)?(?:<a id="([^"]+)"><\/a>)?(?:\*\*(\d+(?:\.\d+)+) -\*\*)?/.exec(
        line,
      )!
    if (!rule[1] && !rule[2]) return
    // Only lines indented past its own marker continue it, so a sibling sub-bullet doesn't.
    const deeper = new RegExp(String.raw`^\s{${/^\s*/.exec(line)![0].length + 2},}\S`)
    let end = i + 1
    while (end < lines.length && deeper.test(lines[end])) end++
    // An unnumbered rule's bold names it, as a number would.
    const bold = rule[2] ? '' : (/^\*\*[^*\n]+\*\*/.exec(line.slice(rule[0].length))?.[0] ?? '')
    const leadEnd = rule[0].length + bold.length
    found.push({ id: rule[1], number: rule[2], line: i + 1, endLine: end, leadStart, leadEnd })
  })
  const headings = found.filter((t) => t.level)
  headings.forEach((h, n) => {
    const next = headings.slice(n + 1).find((o) => o.level! <= h.level!)
    if (next) h.endLine = next.line - 1
  })
  return found
}

/** Every doc and skill file in a repo, by how citations name it. */
function readDocs(files: Map<string, string>): Map<string, Doc> {
  const docs = new Map<string, Doc>()
  for (const [path, text] of files) {
    const key = docKey(path)
    if (key) docs.set(key, { path, text, targets: targets(text) })
  }
  return docs
}

/** A comment as a passage, with continuation lines joined so a citation across them reads whole. */
function commentPassage({ start, column, text }: Comment): Passage {
  // Each line's offset in the joined text, and the file column its kept text starts at.
  const starts: { at: number; column: number }[] = []
  let joined = ''
  for (const line of text.split(/\r?\n/)) {
    const continues = joined !== '' && /^\s*(\/\/|\*(?!\*))/.test(line)
    joined += continues ? ' ' : '\n'
    const kept = line.replace(/^\s*(\/\/|\*(?!\*)|<!--)\s?/, '')
    // Only the first line starts partway along; the rest hold their file line from column 0.
    const lineStart = starts.length ? 0 : column
    starts.push({ at: joined.length, column: lineStart + line.length - kept.length })
    joined += kept
  }
  return {
    text: joined,
    placeAt: (offset) => {
      const i = starts.findLastIndex(({ at }) => at <= offset)
      return { line: start + i, column: starts[i].column + offset - starts[i].at }
    },
    hoverNote: text.startsWith('/**'),
  }
}

/** Where a file's citations can be: a doc whole, or each of code's comments. */
function passages(file: string, text: string): Passage[] {
  if (codeExtensions.has(extname(file))) return (fileComments(file, text) ?? []).map(commentPassage)
  return [{ text, placeAt: (offset) => placeAt(text, offset), hoverNote: false }]
}

/** A code span, in a doc or a comment alike; an empty one pairs its backticks too. */
const codeSpan = /`([^`\n]*)`/g

/** Every citation in one passage of a file. `names` are the docs' bare names, without `.md`. */
function passageCitations(file: string, passage: Passage, names: string[]): Citation[] {
  const alt = names.join('|')
  const isCode = codeExtensions.has(extname(file))
  // A code span is an example of a citation, not one.
  let body = passage.text.replace(codeSpan, (span) => ' '.repeat(span.length))
  const found: Citation[] = []
  // Each pattern blanks what it reads, so a looser one after it can't read the same text again.
  const read = (pattern: RegExp, each: (m: RegExpMatchArray) => void) => {
    for (const m of [...body.matchAll(pattern)]) {
      each(m)
      body = body.slice(0, m.index) + ' '.repeat(m[0].length) + body.slice(m.index! + m[0].length)
    }
  }
  const add = (
    m: RegExpMatchArray,
    cited: Pick<Citation, 'doc' | 'number' | 'fragment' | 'shownNumber'>,
    form: Citation['form'] = 'id',
  ) => {
    const place = passage.placeAt(m.index!)
    const end = passage.placeAt(m.index! + m[0].length)
    const raw = m[0].replace(/\s+/g, ' ')
    found.push({ file, ...place, end, raw, inHoverNote: passage.hoverNote, form, ...cited })
  }
  const doc = String.raw`(?:\b(${alt})\.md|(${skillFile}))`
  const section = String.raw`§\s?(\d+(?:\.\d+)*)`
  read(new RegExp(String.raw`\[([^\]]*)\]\([^)\s]*?${doc}#([^)\s]+)\)`, 'g'), (m) =>
    add(m, {
      doc: m[2] ? `${m[2]}.md` : m[3],
      fragment: m[4],
      shownNumber: new RegExp(section).exec(m[1])?.[1],
    }),
  )
  read(new RegExp(String.raw`${doc}#([\w-]+)(?:\s+\(${section}\))?`, 'g'), (m) =>
    add(m, { doc: m[1] ? `${m[1]}.md` : m[2], fragment: m[3], shownNumber: m[4] }),
  )
  const sections = new RegExp(
    String.raw`\b(${alt})(?:\.md)?(?:\]\([^)]*\))?(?:'s|,)?\s+((?:${section})(?:(?:,\s*|\s+and\s+)${section})*)`,
    'g',
  )
  read(sections, (m) => {
    for (const each of m[2].matchAll(new RegExp(section, 'g')))
      add(m, { doc: `${m[1]}.md`, number: each[1] }, 'prose')
  })
  read(new RegExp(String.raw`\b(${alt})(?:\.md)?(?:'s|,)\s+["“][^"”\n]{2,80}["”]`, 'g'), (m) =>
    add(m, { doc: `${m[1]}.md` }, 'prose'),
  )
  const own = docKey(file)
  if (own && !isCode)
    read(new RegExp(section, 'g'), (m) => add(m, { doc: own, number: m[1] }, 'short'))
  return found
}

/** A declaration, with the path of the file it's in. */
export interface Declared extends Declaration {
  path: string
}

/** A file's declarations, each with its path. */
const declarationsOf = (path: string, text: string): Declared[] =>
  (fileDeclarations(path, text) ?? []).map((d) => ({ path, ...d }))

/** What a code span holds, and where. */
interface CodeSpan extends Span {
  text: string
}

/** Every code span in one passage, but those in a fenced block, which hold code rather than name it. */
function passageCodeSpans(passage: Passage): CodeSpan[] {
  const text = passage.text.replace(/^```.*$[\s\S]*?^```.*$/gm, (b) => b.replace(/[^\n]/g, ' '))
  return [...text.matchAll(codeSpan)]
    .filter((m) => m[1])
    .map((m) => ({
      text: m[1],
      start: passage.placeAt(m.index + 1),
      end: passage.placeAt(m.index + 1 + m[1].length),
    }))
}

/** What each file holds as found, by path, with the text and docs' names it came from. */
const found = new Map<
  string,
  {
    text: string
    names: string
    citations: Citation[]
    codeSpans: CodeSpan[]
    declarations: Declared[]
  }
>()

/**
 * A file's citations unresolved, its code spans and its declarations, read again only once its
 * text or the docs' names change.
 */
function foundIn(path: string, text: string, names: string[]) {
  // A doc added or gone changes what reads as a citation, in every file.
  const key = names.join('|')
  const kept = found.get(path)
  if (kept?.text === text && kept.names === key) return kept
  const each = passages(path, text)
  const citations = each.flatMap((p) => passageCitations(path, p, names))
  const declarations = declarationsOf(path, text)
  const codeSpans = each.flatMap(passageCodeSpans)
  const parsed = { text, names: key, citations, codeSpans, declarations }
  found.set(path, parsed)
  return parsed
}

/** The docs' bare names, without `.md`; a skill file is cited by its path. */
const docNames = (docs: Map<string, Doc>) =>
  [...docs.keys()].filter((key) => !key.includes('/')).map((key) => key.replace(/\.md$/, ''))

/** What a citation lands on, by its id or else its number. */
function resolve(cited: Pick<Citation, 'number' | 'fragment'>, all: Target[]) {
  if (cited.fragment) return all.find((t) => t.id === cited.fragment)
  if (cited.number) return all.find((t) => t.number === cited.number)
  return undefined
}

/** Every citation in one file with what it lands on, each short one read against the doc it names. */
function resolvedCitations(path: string, text: string, docs: Map<string, Doc>): Citation[] {
  const own = docKey(path)
  const numbered = !!own && !!docs.get(own)?.targets.some((t) => t.number)
  // Resolving writes on each, so it works on copies and the kept parse stays as found.
  const cited = foundIn(path, text, docNames(docs)).citations.map((c) => ({ ...c }))
  const targetsOf = (doc: string) => docs.get(doc)?.targets ?? []
  for (const c of cited) {
    if (c.form === 'short') {
      const beside = new Set(
        cited.filter((o) => o.line === c.line && o.doc !== own).map((o) => o.doc),
      )
      // In a doc with numbers it is its own; another doc beside it with that number may be meant.
      if (numbered) c.alsoIn = [...beside].filter((doc) => resolve(c, targetsOf(doc)))
      // In a doc with no numbers of its own, it is the one other doc beside it.
      else {
        c.shortUnresolved = beside.size !== 1
        if (c.shortUnresolved) continue
        c.doc = [...beside][0]
      }
    }
    c.target = resolve(c, targetsOf(c.doc))
  }
  return cited
}

function byNameOf(declared: Iterable<Declared>) {
  const byName = new Map<string, Declared[]>()
  for (const d of declared) {
    const same = byName.get(d.name)
    if (same) same.push(d)
    else byName.set(d.name, [d])
  }
  return byName
}

const declarationsByName = (files: Map<string, string>, names: string[]) =>
  byNameOf(
    [...files]
      .filter(([path]) => citable(path))
      .flatMap(([path, text]) => foundIn(path, text, names).declarations),
  )

/** The text of each code span in one version of a file. */
const spansIn = (path: string, text: string) =>
  passages(path, text)
    .flatMap(passageCodeSpans)
    .map((s) => s.text)

/** What a code span names: one declaration, or the several it could mean. */
interface Naming {
  declaration?: Declared
  ambiguous: Declared[]
  /** Whether its prefix is a call site's variable rather than a container or file name. */
  prefixIsVariable: boolean
}

/** Kinds `name()` can't mean. */
const uncallable = new Set<Declared['kind']>([
  'property',
  'interface',
  'type',
  'enum',
  'enumMember',
])

const stemOf = (path: string) => basename(path, extname(path))

const onlyOne = <T>(list: T[]) => (list.length === 1 ? list[0] : undefined)

/**
 * What a code span in file `from` names, as `name`, `name()` or `Prefix.name`: the only declaration
 * by that name, else the only one in `from`, as a comment's own scope reads it, else the only one
 * exported. A prefix is the declaration's container or its file's name; any other is a call site's
 * variable, as `drafts.addMark`, so the member alone is named, among exports.
 */
function naming(text: string, from: string, byName: Map<string, Declared[]>): Naming | undefined {
  const named = /^(?:([A-Za-z_$][\w$]*)\.)?([A-Za-z_$][\w$]*)(\(\))?$/.exec(text)
  if (!named) return undefined
  const [, prefix, name, call] = named
  const byIt = byName.get(name) ?? []
  const inPrefix = byIt.filter((d) => d.container === prefix || stemOf(d.path) === prefix)
  const prefixIsVariable = !!prefix && !inPrefix.length
  // A variable reaches another file's declaration only if it's exported, so `router.resolve()` isn't ours.
  const scope = prefixIsVariable ? byIt.filter((d) => d.exported) : prefix ? inPrefix : byIt
  const all = scope.filter((d) => !call || !uncallable.has(d.kind))
  const exported = all.filter((d) => d.exported)
  // A plain word is mostly a parameter or prose's own, as `doc` or `root`, so it needs a module's export.
  if ((!prefix || prefixIsVariable) && !call && /^[a-z]+$/.test(name)) {
    const declaration = onlyOne(exported.filter((d) => !d.container))
    return { declaration, ambiguous: [], prefixIsVariable }
  }
  const declaration =
    onlyOne(all) ?? onlyOne(all.filter((d) => d.path === from)) ?? onlyOne(exported)
  return { declaration, ambiguous: declaration ? [] : all, prefixIsVariable }
}

/**
 * The one path a code span names: itself, or the only one ending in it. Its extension is always
 * written, a component's too, so a file reads apart from a bare name, which is a declaration's.
 */
function linkedPath(name: string, paths: Set<string>): string | undefined {
  if (paths.has(name)) return name
  const ends = [...paths].filter((p) => p.endsWith(`/${name}`))
  return ends.length === 1 ? ends[0] : undefined
}

/**
 * Each code span its file held at HEAD that named a declaration or a citable file there and doesn't
 * now, so a rename or removal in code can't unlink a doc's name unseen. A span new to its file is
 * trusted, as its writer just wrote it.
 */
function goneNames(files: Map<string, string>, gitHead: Map<string, string>, names: string[]) {
  const byName = declarationsByName(files, names)
  // Parsed apart from the cache, which keeps one text a path and would churn between the two.
  const headByName = byNameOf([...gitHead].flatMap(([path, text]) => declarationsOf(path, text)))
  const headPaths = new Set(gitHead.keys())
  const paths = new Set(files.keys())
  const problems: Problem[] = []
  for (const [path, text] of files) {
    if (!citable(path)) continue
    const head = gitHead.get(path) ?? ''
    // Per span, not per line: a doc's paragraph is one line, so one edit would trust all of it.
    const held = head === text ? undefined : new Set(spansIn(path, head))
    for (const { text: span, start, end } of foundIn(path, text, names).codeSpans) {
      if (held && !held.has(span)) continue
      const gone = (was: string, now: string) => {
        const detail = `\`${span}\` named ${was} at HEAD, and ${now}`
        problems.push({ kind: 'name gone', file: path, start, end, detail })
      }
      const was = naming(span, path, headByName)
      const now = naming(span, path, byName)
      const d = was?.declaration
      if (d) {
        const named = `${d.container ? `${d.container}.` : ''}${d.name} in ${d.path}`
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
 * Every citation's problems across a repo, given as relative `/`-separated path → text, with its
 * files as committed at git HEAD in `gitHead`, which tells a short citation a renumber left behind
 * and a code span a change to the code left behind.
 */
export function checkCitations(
  files: Map<string, string>,
  gitHead = new Map<string, string>(),
): Report {
  const docs = readDocs(files)
  const gitHeadDocs = readDocs(gitHead)
  const report: Report = { citations: 0, problems: [] }

  for (const { path, targets } of docs.values()) {
    const seen = new Map<string, number>()
    for (const t of targets.filter((t) => t.id)) {
      const first = seen.get(t.id!)
      if (first)
        report.problems.push({
          kind: 'duplicate id',
          file: path,
          start: { line: t.line, column: t.leadStart },
          end: { line: t.line, column: t.leadEnd },
          detail: `${t.id}, also on line ${first}`,
        })
      else seen.set(t.id!, t.line)
    }
  }

  for (const [path, text] of files) {
    if (!citable(path)) continue
    const isCode = codeExtensions.has(extname(path))
    const lines = text.split(/\r?\n/)
    const gitHeadLines = new Set(gitHead.get(path)?.split(/\r?\n/))
    const landed = new Map<string, number>()
    for (const c of resolvedCitations(path, text, docs)) {
      report.citations++
      const problem = (kind: Problem['kind'], detail: string) => ({
        kind,
        file: path,
        start: { line: c.line, column: c.column },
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
        c.form === 'short' && gitHeadLines.has(lines[c.line - 1])
          ? resolve(c, gitHeadDocs.get(c.doc)?.targets ?? [])?.id
          : undefined
      if (was) {
        const now = docs.get(c.doc)?.targets.find((t) => t.id === was)
        if (now?.number !== c.number) {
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
      if (!isCode || c.inHoverNote) continue
      const key = `${c.doc}:${target.line}`
      const first = landed.get(key)
      if (first) report.problems.push(problem('cited twice', `${c.raw}, also on line ${first}`))
      else landed.set(key, c.line)
    }
  }
  report.problems.push(...goneNames(files, gitHead, docNames(docs)))
  return report
}

/** What a citation lands on. */
export interface Section {
  doc: string
  line: number
  text: string
}

/** A target's lines, through the end of its section or bullet. */
function section(doc: Doc, target: Target): Section {
  const lines = doc.text.split(/\r?\n/).slice(target.line - 1, target.endLine)
  return { doc: doc.path, line: target.line, text: lines.join('\n').trimEnd() }
}

/** The lines a citation lands on, read as the check reads one in a doc. */
export function citedText(files: Map<string, string>, citation: string): Section | undefined {
  const docs = readDocs(files)
  const [cited] = resolvedCitations('', citation, docs)
  if (!cited?.target) return undefined
  return section(docs.get(cited.doc)!, cited.target)
}

/** A stretch of a file, from its first character to just past its last. */
export interface Span {
  start: Place
  end: Place
}

/** A citation's span, and the section it lands on unless it dangles. */
export interface Cited extends Span {
  section?: Section
  /** For a cited rule, the heading or rule it sits in, so it's read in its place. */
  context?: Section
}

const before = (a: Place, b: Place) => a.line < b.line || (a.line === b.line && a.column < b.column)

const within = (at: Place, { start, end }: Span) => !before(at, start) && before(at, end)

const spanOf = ({ line, column, end }: Citation): Span => ({ start: { line, column }, end })

/** The nearest target above one whose lines hold all of its own. */
function container({ targets }: Doc, target: Target): Target | undefined {
  return targets.slice(0, targets.indexOf(target)).findLast((t) => t.endLine >= target.endLine)
}

/** The citation over a place in one of `files`. */
export function citedAt(files: Map<string, string>, path: string, at: Place): Cited | undefined {
  const docs = readDocs(files)
  const cited = resolvedCitations(path, files.get(path) ?? '', docs).find((c) =>
    within(at, spanOf(c)),
  )
  if (!cited) return undefined
  const { target } = cited
  if (!target) return spanOf(cited)
  const doc = docs.get(cited.doc)!
  // A heading's section already holds its rules, and the title's is the whole doc.
  const around = target.level ? undefined : container(doc, target)
  const context = around?.level === 1 ? undefined : around
  return {
    ...spanOf(cited),
    section: section(doc, target),
    context: context && section(doc, context),
  }
}

/** Where every citation in one of `files` sits, whether it lands or dangles. */
export function citationSpans(files: Map<string, string>, path: string): Span[] {
  const names = docNames(readDocs(files))
  return foundIn(path, files.get(path) ?? '', names).citations.map(spanOf)
}

/** Where a cited heading's or rule's lead sits, or a cited declaration's name, and each place that cites it. */
export interface Citers {
  lead: Span
  citers: ({ file: string; raw: string } & Span)[]
}

/** Every code span in a repo, each with what it names. */
const everyCodeSpan = (
  files: Map<string, string>,
  names: string[],
  byName: Map<string, Declared[]>,
) =>
  [...files]
    .filter(([file]) => citable(file))
    .flatMap(([file, text]) =>
      foundIn(file, text, names).codeSpans.map((span) => ({
        file,
        span,
        named: naming(span.text, file, byName),
      })),
    )

/** The part of a code span that links. */
const past = ({ text, start, end }: CodeSpan, { prefixIsVariable }: Naming): Span => ({
  start: {
    line: start.line,
    column: start.column + (prefixIsVariable ? text.indexOf('.') + 1 : 0),
  },
  end,
})

/** Each declaration in a code file that a code span names, with its name as lead and those spans as citers. */
function declarationCiters(files: Map<string, string>, docs: Map<string, Doc>, path: string) {
  const names = docNames(docs)
  const spans = everyCodeSpan(files, names, declarationsByName(files, names))
  return foundIn(path, files.get(path) ?? '', names)
    .declarations.map((d) => ({
      lead: { start: d.start, end: d.end },
      citers: spans
        .filter(({ named }) => named?.declaration === d)
        .map(({ file, span, named }) => ({
          file,
          raw: `\`${span.text}\``,
          ...past(span, named!),
        })),
    }))
    .filter(({ citers }) => citers.length)
}

/** Every citation in a repo, each with what it lands on. */
const everyCitation = (files: Map<string, string>, docs: Map<string, Doc>) =>
  [...files]
    .filter(([file]) => citable(file))
    .flatMap(([file, text]) => resolvedCitations(file, text, docs))

/** Where a target's lead sits on its line. */
const leadOf = ({ line, leadStart, leadEnd }: Target): Span => ({
  start: { line, column: leadStart },
  end: { line, column: leadEnd },
})

/**
 * Each heading or rule in a doc that something cites, or each declaration in code that a code span
 * names, with its lead and its citers.
 */
export function citersIn(files: Map<string, string>, path: string): Citers[] {
  const docs = readDocs(files)
  const key = docKey(path)
  const doc = key ? docs.get(key) : undefined
  if (!doc) return declarationCiters(files, docs, path)
  const all = everyCitation(files, docs)
  return doc.targets
    .map((t) => ({
      lead: leadOf(t),
      citers: all
        .filter((c) => c.target === t)
        .map((c) => ({ file: c.file, raw: c.raw, ...spanOf(c) })),
    }))
    .filter(({ citers }) => citers.length)
}

/** The cited heading, rule or declaration whose lead holds a place in a file, with its citers, if any. */
export const citersOf = (files: Map<string, string>, path: string, at: Place) =>
  citersIn(files, path).find(({ lead }) => within(at, lead))

/** The line an id sits on in one of `files`, by its repo path, as a relative link finds it. */
export function lineOfId(files: Map<string, string>, path: string, id: string): number | undefined {
  const text = files.get(path)
  return text === undefined ? undefined : targets(text).find((t) => t.id === id)?.line
}

/** Where a code span naming a repo file sits, the file's path, and when asked at a place, its head. */
export interface FileLink extends Span {
  path: string
  head?: string
}

/** Each code span in one of `files` that names one of the repo's `paths`. */
export function fileLinks(
  files: Map<string, string>,
  paths: Iterable<string>,
  path: string,
): FileLink[] {
  const names = docNames(readDocs(files))
  const all = new Set(paths)
  return foundIn(path, files.get(path) ?? '', names).codeSpans.flatMap(({ text, start, end }) => {
    const linked = linkedPath(text, all)
    return linked ? [{ path: linked, start, end }] : []
  })
}

/**
 * A file's opening: a doc's before its first section, past any front matter, or code's `//` header
 * and the note on the export named for its file (CLAUDE.md#file-header (§2.3)).
 */
function headOf(path: string, text: string): string | undefined {
  if (extname(path) === '.md') {
    const body = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '').replace(/^(\s*\n)+/, '')
    const next = targets(body).find((t) => t.level && t.line > 1)
    const lines = body.split(/\r?\n/).slice(0, next ? next.line - 1 : undefined)
    return lines.join('\n').trim() || undefined
  }
  const comments = fileComments(path, text) ?? []
  const lines = text.split(/\r?\n/)
  const [first] = comments
  // A header opens the file, or a component's script; a `///` is a directive, not one.
  const opens =
    /^\/\/(?!\/)/.test(first?.text ?? '') &&
    !first.column &&
    /^\s*(<script[^>]*>)?\s*$/.test(lines.slice(0, first.start - 1).join('\n'))
  const header = opens ? first.text.replace(/^\s*\/\/ ?/gm, '') : undefined
  // Found by name, since helpers sit above their caller and the main export is often last.
  const name = stemOf(path)
  const named = name[0].toUpperCase() + name.slice(1)
  const declares =
    /^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|let|class|interface|type)\s+(\w+)/
  const noteOn = (n: string) =>
    comments.find((c) => c.text.startsWith('/**') && declares.exec(lines[c.end] ?? '')?.[1] === n)
  const note = [name, named, `use${named}`].map(noteOn).find(Boolean)
  const noted = note?.text.replace(/^\/\*\*\s*|\s*\*\/$/g, '').replace(/^\s*\* ?/gm, '')
  return [header, noted].filter(Boolean).join('\n\n') || undefined
}

/** The file link over a place in one of `files`, with the head of the file it opens, if it has one. */
export function fileLinkAt(
  files: Map<string, string>,
  paths: Iterable<string>,
  path: string,
  at: Place,
): FileLink | undefined {
  const link = fileLinks(files, paths, path).find((l) => within(at, l))
  if (!link) return undefined
  const text = files.get(link.path)
  const head = text === undefined ? undefined : headOf(link.path, text)
  return head ? { ...link, head } : link
}

/** Where a code span naming a declaration sits, and the declaration. */
export interface SymbolLink extends Span {
  declaration: Declared
}

/** Each code span in one of `files` that names one declaration in the repo's code. */
export function symbolLinks(files: Map<string, string>, path: string): SymbolLink[] {
  const names = docNames(readDocs(files))
  const byName = declarationsByName(files, names)
  return foundIn(path, files.get(path) ?? '', names).codeSpans.flatMap((span) => {
    const named = naming(span.text, path, byName)
    return named?.declaration ? [{ declaration: named.declaration, ...past(span, named) }] : []
  })
}

/** The symbol link over a place in one of `files`. */
export const symbolLinkAt = (files: Map<string, string>, path: string, at: Place) =>
  symbolLinks(files, path).find((l) => within(at, l))

/** A code span naming several declarations, none of them by the rules, and each way to write one that would. */
export interface NameProblem extends Span {
  file: string
  text: string
  fixes: string[]
}

/** Each code span in the repo that could name several declarations, so names none. */
export function nameProblems(files: Map<string, string>): NameProblem[] {
  const names = docNames(readDocs(files))
  const byName = declarationsByName(files, names)
  return everyCodeSpan(files, names, byName).flatMap(
    ({ file, span: { text, start, end }, named }) => {
      const ambiguous = named?.ambiguous ?? []
      if (!ambiguous.length) return []
      const call = text.endsWith('()') ? '()' : ''
      // Only a form that names its one declaration, so a spec helper mirrored in a twin file has none.
      const fixes = ambiguous
        .map((d) => ({ d, form: `${d.container ?? stemOf(d.path)}.${d.name}${call}` }))
        .filter(({ d, form }) => naming(form, file, byName)?.declaration === d)
        .map(({ form }) => form)
      return [{ file, text, start, end, fixes }]
    },
  )
}

/** The citable files committed at HEAD, as path → text, by HEAD's own list, so one gone since is too. */
export function readGitHead(): Map<string, string> {
  // From the root, as pre-commit runs this in its `.staged/` copy, which HEAD doesn't hold.
  const tree = spawnSync('git', ['ls-tree', '-r', '--full-tree', '--name-only', 'HEAD'], {
    encoding: 'utf8',
  })
  const wanted = tree.stdout.split('\n').filter((p) => p && citable(p))
  // One `git cat-file` for them all, as a `git show` each costs seconds across the repo's code.
  const listed = wanted.map((p) => `HEAD:${p}\n`).join('')
  const out = spawnSync('git', ['cat-file', '--batch'], {
    input: listed,
    maxBuffer: Infinity,
  }).stdout
  const gitHead = new Map<string, string>()
  let at = 0
  for (const path of wanted) {
    const headerEnd = out.indexOf('\n', at)
    // `<sha> blob <size>`, then the bytes and a newline; or `<name> missing`, with nothing after.
    const size = /^\S+ blob (\d+)$/.exec(out.toString('utf8', at, headerEnd))?.[1]
    at = headerEnd + 1
    if (size === undefined) continue
    gitHead.set(path, out.toString('utf8', at, at + Number(size)))
    at += Number(size) + 1
  }
  return gitHead
}

/** Every file in a repo under `root`, as its path from `root`, which a code span can name. */
export function listRepo(root = '.'): string[] {
  const at = (path: string) => join(root, path)
  if (existsSync(at('.git'))) {
    // Through git, so a locally excluded private file isn't read.
    const listed = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
    })
    return listed.stdout.split('\n').filter((p) => p && existsSync(at(p)))
  }
  // Pre-commit's `.staged/` copy has no `.git`, and holds only what's staged.
  const walk = (dir: string): string[] =>
    readdirSync(at(dir)).flatMap((name) => {
      const path = dir === '.' ? name : `${dir}/${name}`
      if (name === 'node_modules') return []
      return statSync(at(path)).isDirectory() ? walk(path) : [path]
    })
  return walk('.')
}

/** Every file a citation can be in or land on, under `root`, as path from `root` → text. */
export function readRepo(root = '.', paths = listRepo(root)): Map<string, string> {
  return new Map(paths.filter(citable).map((p) => [p, readFileSync(join(root, p), 'utf8')]))
}
