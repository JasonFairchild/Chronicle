// What the editor and npm run cite ask of the repo's citations and code spans: what one lands on,
// what cites a heading, rule or declaration, and the file or declaration a code span names.
import { extname } from 'node:path'

import { fileComments, type Place, type Span } from './comments.ts'
import { type Declaration } from './declarations.ts'
import {
  type Citation,
  type CodeSpan,
  type Doc,
  docKey,
  docNames,
  foundIn,
  readDocs,
  resolvedCitations,
  type Target,
  targets,
} from './found.ts'
import { declarationsByName, linkedPath, type Naming, naming, stemOf } from './naming.ts'

/** What a citation lands on. */
export interface Section {
  doc: string
  line: number
  text: string
}

/** A citation's span, and the section it lands on unless it dangles. */
export interface Cited extends Span {
  section?: Section
  /** For a cited rule, the heading or rule it sits in, so it's read in its place. */
  context?: Section
}

/** A span alone, without the doc and target a citation carries besides. */
const spanOf = ({ start, end }: Span): Span => ({ start, end })

/** A target's lines, through the end of its section or bullet. */
function section(doc: Doc, target: Target): Section {
  const lines = doc.text.split(/\r?\n/).slice(target.line - 1, target.endLine)
  return { doc: doc.path, line: target.line, text: lines.join('\n').trimEnd() }
}

/** A citation as written, its whitespace run together, and in which form. */
export interface Written extends Cited {
  raw: string
  form: Citation['form']
}

/** Each citation in text away from its file, as a hover shows a doc comment, where a `§N` alone names no doc. */
export function citationsIn(files: Map<string, string>, text: string): Written[] {
  const docs = readDocs(files)
  return resolvedCitations('', text, docs).map((c) => ({
    ...spanOf(c),
    raw: c.raw,
    form: c.form,
    section: c.target && section(docs.get(c.doc)!, c.target),
  }))
}

/** The lines a citation lands on. */
export const citedText = (files: Map<string, string>, citation: string): Section | undefined =>
  citationsIn(files, citation)[0]?.section

const before = (a: Place, b: Place) => a.line < b.line || (a.line === b.line && a.column < b.column)

const within = (at: Place, { start, end }: Span) => !before(at, start) && before(at, end)

/** The nearest target above one whose lines hold all of its own. */
function container({ targets }: Doc, target: Target): Target | undefined {
  return targets.slice(0, targets.indexOf(target)).findLast((t) => t.endLine >= target.endLine)
}

/** The citation over a place in one of `files`. */
export function citedAt(files: Map<string, string>, path: string, at: Place): Cited | undefined {
  const docs = readDocs(files)
  const cited = resolvedCitations(path, files.get(path) ?? '', docs).find((c) => within(at, c))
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
  const names = docNames(files.keys())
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
  byName: Map<string, Declaration[]>,
) =>
  [...files].flatMap(([file, text]) =>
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
  const names = docNames([...docs.values()].map((d) => d.path))
  const spans = everyCodeSpan(files, names, declarationsByName(files, names))
  return foundIn(path, files.get(path) ?? '', names)
    .declarations.map((d) => ({
      lead: spanOf(d),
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
  [...files].flatMap(([file, text]) => resolvedCitations(file, text, docs))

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
      lead: t.lead,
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
  const names = docNames(files.keys())
  const all = new Set(paths)
  return foundIn(path, files.get(path) ?? '', names).codeSpans.flatMap(({ text, start, end }) => {
    const linked = linkedPath(text, all)
    return linked ? [{ path: linked, start, end }] : []
  })
}

/**
 * A file's opening: a doc's before its first section, past any front matter, or code's `//` header
 * and the doc comment on the export named for its file (CLAUDE.md#file-header (§2.3)).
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
  const docCommentOn = (n: string) =>
    comments.find((c) => c.text.startsWith('/**') && declares.exec(lines[c.end] ?? '')?.[1] === n)
  const docComment = [name, named, `use${named}`].map(docCommentOn).find(Boolean)
  const documented = docComment?.text.replace(/^\/\*\*\s*|\s*\*\/$/g, '').replace(/^\s*\* ?/gm, '')
  return [header, documented].filter(Boolean).join('\n\n') || undefined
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
  declaration: Declaration
}

/** Each code span in one of `files` that names one declaration in the repo's code. */
export function symbolLinks(files: Map<string, string>, path: string): SymbolLink[] {
  const names = docNames(files.keys())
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
  const names = docNames(files.keys())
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
