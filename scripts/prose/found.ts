// Finds the citations, other Markdown links and code spans in docs, skills and code comments, and
// resolves each citation. A file's finds are kept until its text or the set of docs changes.
import { basename, extname, posix } from 'node:path'

import { type Comment, fileComments, type Place, placeAt, type Span } from './comments.ts'
import { type Declaration, fileDeclarations } from './declarations.ts'
import { byNameOf } from './naming.ts'

/** Anything a citation can land on, cited or not: a heading, or a rule with an id or a number. */
export interface Target {
  /** "4", "5.2" or a lettered "D1.2", from a numbered heading or rule. */
  number?: string
  id?: string
  line: number
  /** Last line of the section or bullet, inclusive. */
  endLine: number
  /** Past a heading's marks or a rule's bullet, to the end of a heading's line or a rule's id and bold. */
  lead: Span
  /** A heading's level, the title's being 1; a rule has none. */
  level?: number
}

/** A doc or skill file, under the name citations give it. */
export interface Doc {
  path: string
  text: string
  targets: Target[]
}

export interface Citation extends Span {
  file: string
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
  /** In a doc comment, which is read on hover away from the file, so may repeat a citation. */
  inDocComment: boolean
  raw: string
  /** What it lands on, once resolved. */
  target?: Target
  /** A short citation in a doc without numbers, beside no other doc or several, so naming none. */
  shortUnresolved?: boolean
  /** For a short citation in a doc with numbers, the other docs beside it with its number too. */
  alsoIn?: string[]
}

/** A Markdown link that isn't a citation. */
interface Link extends Span {
  file: string
  /** Its destination as written. */
  to: string
}

/** Text a file's citations can be in, with a way back from an offset to its place in the file. */
interface Passage {
  text: string
  placeAt: (offset: number) => Place
  docComment: boolean
}

const codeExtensions = new Set(['.ts', '.vue', '.js', '.css', '.jsonc'])
/** Whether a file is code, whose citations can only be in its comments. */
export const isCode = (path: string) => codeExtensions.has(extname(path))
const skillFile = String.raw`\.claude/skills/[\w-]+/[\w.-]+\.md`

/** A doc's bare name, or a skill file's repo path, which is how citations name it. */
export function docKey(path: string): string | undefined {
  // Shares `docs/CLAUDE.md`'s bare name but only imports it, so citations mean that one.
  if (path === 'CLAUDE.md') return undefined
  if (/^(docs\/(plans\/)?)?[A-Z_]+\.md$/.test(path)) return basename(path)
  if (new RegExp(`^${skillFile}$`).test(path)) return path
  return undefined
}

/** A link's path as a reader opens it, or as written where a stray `%` would throw. */
function decoded(path: string) {
  try {
    return decodeURI(path)
  } catch {
    return path
  }
}

/** The repo path a Markdown link in `file` opens, and its fragment; nothing for a web link. */
export function linkOpens(file: string, to: string) {
  if (/^[a-z][\w+.-]*:/i.test(to)) return undefined
  const written = decoded(to.replace(/[#?].*$/, ''))
  const fragment = /#(.+)/.exec(to)?.[1]
  if (!written) return { path: file, fragment }
  const from = written.startsWith('/') ? '.' : posix.dirname(file)
  return { path: posix.join(from, written).replace(/\/$/, ''), fragment }
}

/** Numbers joined by dots, the first after a letter where a doc numbers a part apart, as "D1.2". */
const sectionNumber = String.raw`[A-Z]?\d+(?:\.\d+)*`

/** A doc's headings, ids and numbered rules, each with the lines it spans. */
export function targets(text: string): Target[] {
  const lines = text.split(/\r?\n/)
  const found: Target[] = []
  let fence = false
  lines.forEach((line, i) => {
    if (line.startsWith('```')) fence = !fence
    if (fence) return
    const leadStart = /^\s*(?:#{1,6}\s+|[-*]\s+|\d+\.\s+)?/.exec(line)![0].length
    const lead = (end: number) => ({
      start: { line: i + 1, column: leadStart },
      end: { line: i + 1, column: end },
    })
    const heading = new RegExp(
      String.raw`^(#{1,6})\s+(?:<a id="([^"]+)"><\/a>)?(?:(${sectionNumber})\.?\s)?`,
    ).exec(line)
    if (heading) {
      const [, marks, id, number] = heading
      const level = marks.length
      found.push({ id, number, line: i + 1, endLine: lines.length, lead: lead(line.length), level })
      return
    }
    const rule =
      /^\s*(?:[-*]\s+|\d+\.\s+)?(?:<a id="([^"]+)"><\/a>)?(?:\*\*([A-Z]?\d+(?:\.\d+)+) -\*\*)?/.exec(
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
    found.push({ id: rule[1], number: rule[2], line: i + 1, endLine: end, lead: lead(leadEnd) })
  })
  const headings = found.filter((t) => t.level)
  headings.forEach((h, n) => {
    const next = headings.slice(n + 1).find((o) => o.level! <= h.level!)
    if (next) h.endLine = next.line - 1
  })
  return found
}

/** What a code span holds, and where. */
export interface CodeSpan extends Span {
  text: string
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
    docComment: text.startsWith('/**'),
  }
}

/** Where a file's citations can be: a doc whole, or each of code's comments. */
function passages(file: string, text: string): Passage[] {
  if (isCode(file)) return (fileComments(file, text) ?? []).map(commentPassage)
  return [{ text, placeAt: (offset) => placeAt(text, offset), docComment: false }]
}

/** Tries double backticks first, so a span with a backtick inside reads as one. */
const codeSpan = /``(.+?)``|`([^`\n]*)`/g

/**
 * Every citation in one passage of a file, and every Markdown link that isn't one.
 *
 * @param docNames The docs' bare names, without `.md`.
 */
function passageCitations(file: string, passage: Passage, docNames: string[]) {
  const alt = docNames.join('|')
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
    const start = passage.placeAt(m.index!)
    const end = passage.placeAt(m.index! + m[0].length)
    const raw = m[0].replace(/\s+/g, ' ')
    found.push({ file, start, end, raw, inDocComment: passage.docComment, form, ...cited })
  }
  const doc = String.raw`(?:\b(${alt})\.md|(${skillFile}))`
  const section = String.raw`§\s?(${sectionNumber})`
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
  // A doc named plainly or as a link's text, shared so both prose forms read the same names.
  const named = String.raw`\b(${alt})(?:\.md)?(?:\]\([^)]*\))?`
  const sections = new RegExp(
    String.raw`${named}(?:'s|,)?\s+((?:${section})(?:(?:,\s*|\s+and\s+)${section})*)`,
    'g',
  )
  read(sections, (m) => {
    for (const each of m[2].matchAll(new RegExp(section, 'g')))
      add(m, { doc: `${m[1]}.md`, number: each[1] }, 'prose')
  })
  const titled = String.raw`${named}(?:'s|,)\s+["“][^"”\n]{2,80}["”]`
  read(new RegExp(titled, 'g'), (m) => add(m, { doc: `${m[1]}.md` }, 'prose'))
  const own = docKey(file)
  if (own && !isCode(file))
    read(new RegExp(section, 'g'), (m) => add(m, { doc: own, number: m[1] }, 'short'))
  const links: Link[] = []
  // Last, as a prose citation can hold a link to its doc by name.
  read(/\[[^\]\n]*\]\(([^)\s]+)\)/g, (m) => {
    const start = passage.placeAt(m.index!)
    const end = passage.placeAt(m.index! + m[0].length)
    links.push({ file, to: m[1], start, end })
  })
  return { citations: found, links }
}

/** Every code span in one passage, but those in a fenced block, which hold code rather than name it. */
function passageCodeSpans(passage: Passage): CodeSpan[] {
  const text = passage.text.replace(/^```.*$[\s\S]*?^```.*$/gm, (b) => b.replace(/[^\n]/g, ' '))
  return [...text.matchAll(codeSpan)].flatMap((m) => {
    // A double-backticked span drops a space each side, which lets it open or close on a backtick.
    const padded = m[1] !== undefined && /^ .* $/.test(m[1])
    const span = padded ? m[1].slice(1, -1) : (m[1] ?? m[2])
    if (!span) return []
    const at = m.index + m[0].indexOf(span)
    return [{ text: span, start: passage.placeAt(at), end: passage.placeAt(at + span.length) }]
  })
}

/** What each file holds as found, by path, with the text and docs' names it came from. */
const found = new Map<
  string,
  {
    text: string
    docNames: string
    citations: Citation[]
    links: Link[]
    codeSpans: CodeSpan[]
    declarations: Declaration[]
  }
>()

/**
 * A file's citations unresolved, its other Markdown links, its code spans and its declarations,
 * read again only once its text or the docs' names change.
 */
export function foundIn(path: string, text: string, docNames: string[]) {
  // A doc added or gone changes what reads as a citation, in every file.
  const key = docNames.join('|')
  const kept = found.get(path)
  if (kept?.text === text && kept.docNames === key) return kept
  const each = passages(path, text)
  const read = each.map((p) => passageCitations(path, p, docNames))
  const citations = read.flatMap((r) => r.citations)
  const links = read.flatMap((r) => r.links)
  const declarations = fileDeclarations(path, text) ?? []
  const codeSpans = each.flatMap(passageCodeSpans)
  const parsed = { text, docNames: key, citations, links, codeSpans, declarations }
  found.set(path, parsed)
  return parsed
}

/** The text of each code span in one version of a file. */
export const spansIn = (path: string, text: string) =>
  passages(path, text)
    .flatMap(passageCodeSpans)
    .map((s) => s.text)

/** One snapshot of a repo and what's derived from it, each part derived once, so queries agree. */
export interface Corpus {
  /** Each citable file's text, by its repo path. */
  readonly texts: Map<string, string>
  /** Every file's repo path, citable or not, as a code span or a link can name any. */
  readonly paths: Set<string>
  /** Every doc and skill file, by how citations name it. */
  readonly docs: Map<string, Doc>
  /** The docs' bare names, without `.md`; a skill file is cited by its path instead. */
  readonly docNames: string[]
  /** Every code file's declarations, by name. */
  readonly byName: Map<string, Declaration[]>
}

/**
 * Built per run or hover request, never kept, as the hover's texts change with each keystroke.
 *
 * @param paths Files beyond `texts` that a link or code span may name, for a caller that asks.
 */
export function corpusOf(texts: Map<string, string>, paths: Iterable<string> = []): Corpus {
  const docs = new Map<string, Doc>()
  for (const [path, text] of texts) {
    const key = docKey(path)
    if (key) docs.set(key, { path, text, targets: targets(text) })
  }
  const docNames = [...docs.keys()].filter((k) => !k.includes('/')).map((k) => basename(k, '.md'))
  let byName: Map<string, Declaration[]> | undefined
  return {
    texts,
    paths: new Set([...texts.keys(), ...paths]),
    docs,
    docNames,
    // On first use, as it parses every code file, which `cite.ts` never needs.
    get byName() {
      byName ??= byNameOf(
        [...texts].flatMap(([path, text]) => foundIn(path, text, docNames).declarations),
      )
      return byName
    },
  }
}

/** What a citation lands on, by its id or else its number. */
export function findTarget(cited: Pick<Citation, 'number' | 'fragment'>, all: Target[]) {
  if (cited.fragment) return all.find((t) => t.id === cited.fragment)
  if (cited.number) return all.find((t) => t.number === cited.number)
  return undefined
}

/** Every citation in one file with what it lands on, each short one read against the doc it names. */
export function resolvedCitations(path: string, text: string, corpus: Corpus): Citation[] {
  const { docs, docNames } = corpus
  const own = docKey(path)
  const numbered = !!own && !!docs.get(own)?.targets.some((t) => t.number)
  // Resolving writes on each, so it works on copies and the kept parse stays as found.
  const cited = foundIn(path, text, docNames).citations.map((c) => ({ ...c }))
  const targetsOf = (doc: string) => docs.get(doc)?.targets ?? []
  for (const c of cited) {
    if (c.form === 'short') {
      const beside = new Set(
        cited.filter((o) => o.start.line === c.start.line && o.doc !== own).map((o) => o.doc),
      )
      // In a doc with numbers it is its own; another doc beside it with that number may be meant.
      if (numbered) c.alsoIn = [...beside].filter((doc) => findTarget(c, targetsOf(doc)))
      // In a doc with no numbers of its own, it is the one other doc beside it.
      else {
        c.shortUnresolved = beside.size !== 1
        if (c.shortUnresolved) continue
        c.doc = [...beside][0]
      }
    }
    c.target = findTarget(c, targetsOf(c.doc))
  }
  return cited
}
