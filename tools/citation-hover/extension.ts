// Marks citations and what they cite, each hovered for the other, and code spans naming a repo file
// or declaration; a citation, a named file or a named declaration opens on Ctrl+click.
// Installed from a .vsix away from the repo, so it loads the resolver from the repo it finds.
import { existsSync } from 'node:fs'
import { dirname, extname, join, posix, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

import * as vscode from 'vscode'

import type * as Check from '../../scripts/prose/check.ts'
import type * as Citations from '../../scripts/prose/citations.ts'
import type { Span } from '../../scripts/prose/comments.ts'
import type { Declaration } from '../../scripts/prose/declarations.ts'
import type * as Reads from '../../scripts/prose/repo.ts'

const resolverDir = 'scripts/prose'

/** The line an id sits on in a repo file, if it has it. */
type LineOf = (path: string, id: string) => number | undefined

/** The nearest folder above a file holding the resolver, so other projects are left alone. */
function repoRoot(file: string): string | undefined {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir))
    if (existsSync(join(dir, resolverDir, 'citations.ts'))) return dir
  return undefined
}

/** A file's path in the repo at `root`, `/`-separated as the resolver keys it. */
const repoPath = (root: string, uri: vscode.Uri) => relative(root, uri.fsPath).split(sep).join('/')

/** What the hover calls, by name: knip counts a module used only as `typeof` as all of it used. */
interface Resolver {
  reads: {
    citable: typeof Reads.citable
    listRepo: typeof Reads.listRepo
    readRepo: typeof Reads.readRepo
  }
  citations: {
    citedAt: typeof Citations.citedAt
    citationSpans: typeof Citations.citationSpans
    citersIn: typeof Citations.citersIn
    citersOf: typeof Citations.citersOf
    lineOfId: typeof Citations.lineOfId
    fileLinks: typeof Citations.fileLinks
    fileLinkAt: typeof Citations.fileLinkAt
    symbolLinks: typeof Citations.symbolLinks
    symbolLinkAt: typeof Citations.symbolLinkAt
    nameProblems: typeof Citations.nameProblems
  }
  check: { checkCitations: typeof Check.checkCitations }
}

/** A document's repo, the resolver's modules there, its path in it, the repo's paths, and its files as the editors hold them. */
interface Repo {
  root: string
  citations: Resolver['citations']
  check: Resolver['check']
  path: string
  paths: string[]
  files: Map<string, string>
}

/** The repo holding a document, if it has the resolver and the document is citable. */
async function opened(document: vscode.TextDocument): Promise<Repo | undefined> {
  const root = repoRoot(document.uri.fsPath)
  if (!root) return undefined
  // Cached once loaded, so a change to the resolver needs a window reload.
  const load = (module: string) => import(pathToFileURL(join(root, resolverDir, module)).href)
  const reads: Resolver['reads'] = await load('repo.ts')
  const path = repoPath(root, document.uri)
  if (!reads.citable(path)) return undefined
  const paths = reads.listRepo(root)
  const files = reads.readRepo(root, paths)
  // Every unsaved buffer, so each file's diagnostics match what its editor shows.
  for (const open of vscode.workspace.textDocuments) {
    const at = repoPath(root, open.uri)
    if (open.isDirty && files.has(at)) files.set(at, open.getText())
  }
  files.set(path, document.getText())
  const citations: Resolver['citations'] = await load('citations.ts')
  const check: Resolver['check'] = await load('check.ts')
  return { root, citations, check, path, paths, files }
}

const place = ({ line, character }: vscode.Position) => ({ line: line + 1, column: character })

/** A resolver span as an editor range, whose lines count from 0. */
const range = ({ start, end }: Span) =>
  new vscode.Range(start.line - 1, start.column, end.line - 1, end.column)

/** A repo file, opened at a line if given: the only fragment VS Code reads on a file link. */
const fileUri = (root: string, path: string, line?: number) =>
  vscode.Uri.file(join(root, path)).with({ fragment: line ? `L${line}` : '' })

/** A Markdown link opening a repo file at a line. */
function lineLink(root: string, path: string, line: number): string {
  return `[${path}:${line}](${fileUri(root, path, line).toString()})`
}

/** The key held to follow a citation, as VS Code names it in its own "Follow link". */
function followKey(): string {
  const swapped =
    vscode.workspace.getConfiguration('editor').get('multiCursorModifier') === 'ctrlCmd'
  const mac = process.platform === 'darwin'
  if (swapped) return mac ? 'Option' : 'Alt'
  return mac ? 'Cmd' : 'Ctrl'
}

/** A section's relative links, outside code spans, made absolute, with an `#id` as its line. */
function linksOpened(root: string, doc: string, text: string, lineOf: LineOf): string {
  return text.replace(/`[^`\n]*`|\]\(([^)\s]+)\)/g, (match, href?: string) => {
    if (!href || /^[a-z][\w+.-]*:/i.test(href)) return match
    const [path, id] = href.split('#')
    const file = path ? posix.join(posix.dirname(doc), path) : doc
    return `](${fileUri(root, file, id ? lineOf(file, id) : undefined).toString()})`
  })
}

/** Where a citation lands, linked, then the section itself, and a rule's context below it. */
function citedHover(root: string, cited: Citations.Cited, lineOf: LineOf) {
  const { section, context } = cited
  if (!section) return new vscode.Hover('This citation lands nowhere.', range(cited))
  const text = context ? `${section.text}\n\n---\n\n${context.text}` : section.text
  const link = lineLink(root, section.doc, section.line)
  const md = new vscode.MarkdownString(`§ ${link} · ${followKey()}+click to open\n\n---\n\n`)
  md.appendMarkdown(linksOpened(root, section.doc, text, lineOf))
  return new vscode.Hover(md, range(cited))
}

/**
 * A link hover's first line: an icon for what it opens, a file or a declaration's kind, so the two
 * tell apart at a glance. Alone in its part, since icons read `$(…)` anywhere in the text.
 */
function linkHeader(icon: string, link: string) {
  const md = new vscode.MarkdownString(`$(${icon}) ${link} · ${followKey()}+click to open`)
  md.supportThemeIcons = true
  return md
}

/** The file a code span names, linked, then its head. */
function fileHover(root: string, link: Citations.FileLink, lineOf: LineOf) {
  const header = linkHeader('file', `[${link.path}](${fileUri(root, link.path).toString()})`)
  const head =
    link.head && new vscode.MarkdownString(linksOpened(root, link.path, link.head, lineOf))
  return new vscode.Hover(head ? [header, head] : header, range(link))
}

/** Hovers this extension asks for at a declaration, which it leaves to the others there. */
const forwarding = new Set<string>()

/** A place in a file, as a key, whatever line a file link's URI opens it at. */
const placeKey = (uri: vscode.Uri, { line, character }: vscode.Position) =>
  `${uri.with({ fragment: '' }).toString()}:${line}:${character}`

/** The codicon VS Code's outline gives each kind of declaration. */
const symbolIcons: Record<Declaration['kind'], string> = {
  function: 'symbol-function',
  class: 'symbol-class',
  interface: 'symbol-interface',
  type: 'symbol-structure',
  enum: 'symbol-enum',
  variable: 'symbol-variable',
  method: 'symbol-method',
  property: 'symbol-field',
  enumMember: 'symbol-enum-member',
}

/** The declaration a code span names, linked, then every other hover at it: TypeScript's signature and note, and any other extension's. */
async function symbolHover(root: string, link: Citations.SymbolLink) {
  const { path, start, kind } = link.declaration
  const uri = fileUri(root, path)
  const at = new vscode.Position(start.line - 1, start.column)
  const key = placeKey(uri, at)
  forwarding.add(key)
  try {
    const hovers: vscode.Hover[] =
      (await vscode.commands.executeCommand('vscode.executeHoverProvider', uri, at)) ?? []
    const header = linkHeader(symbolIcons[kind], lineLink(root, path, start.line))
    return new vscode.Hover([header, ...hovers.flatMap((h) => h.contents)], range(link))
  } finally {
    forwarding.delete(key)
  }
}

/** A citer in a doc, a skill or a plan, rather than in a code file's comment. */
const inDoc = (file: string) => extname(file) === '.md'

const times = (n: number, one: string, many: string) =>
  n === 1 ? `once in ${one}` : `${n} times in ${many}`

/** How often something is cited, docs and comments apart, so it can't read as a count of code using it. */
function citedCount(citers: Citations.Citers['citers']): string {
  const docs = citers.filter((c) => inDoc(c.file)).length
  const comments = citers.length - docs
  const counts = [
    docs ? times(docs, 'a doc', 'docs') : '',
    comments ? times(comments, 'a comment', 'comments') : '',
  ]
  return `cited ${counts.filter(Boolean).join(', ')}`
}

/** Every place citing a heading, rule or declaration, each linked, docs first and then comments. */
function citersHover(root: string, { lead, citers }: Citations.Citers) {
  const count = citedCount(citers)
  const md = new vscode.MarkdownString(`**${count[0].toUpperCase()}${count.slice(1)}**\n\n`)
  md.supportThemeIcons = true
  const groups = [
    { label: '$(book) Docs', group: citers.filter((c) => inDoc(c.file)) },
    { label: '$(comment) Comments', group: citers.filter((c) => !inDoc(c.file)) },
  ]
  for (const { label, group } of groups.filter((g) => g.group.length)) {
    md.appendMarkdown(`${label}\n\n`)
    for (const c of group)
      md.appendMarkdown(`- ${lineLink(root, c.file, c.start.line)} \`${c.raw}\`\n`)
    md.appendMarkdown('\n')
  }
  return new vscode.Hover(md, range(lead))
}

/**
 * What the citation under the cursor cites, else the file or declaration a code span there names,
 * else who cites the heading, rule or declaration there: a span in a cited heading is the narrower
 * thing hovered.
 */
async function provideHover(document: vscode.TextDocument, cursor: vscode.Position) {
  if (forwarding.has(placeKey(document.uri, cursor))) return undefined
  const repo = await opened(document)
  if (!repo) return undefined
  const { root, citations, path, paths, files } = repo
  const at = place(cursor)
  const lineOf: LineOf = (file, id) => citations.lineOfId(files, file, id)
  const cited = citations.citedAt(files, path, at)
  if (cited) return citedHover(root, cited, lineOf)
  const link = citations.fileLinkAt(files, paths, path, at)
  if (link) return fileHover(root, link, lineOf)
  const symbol = citations.symbolLinkAt(files, path, at)
  if (symbol) return symbolHover(root, symbol)
  const citers = citations.citersOf(files, path, at)
  return citers && citersHover(root, citers)
}

/** A definition opening `file` at a place, the whole of `origin` its link. */
function definition(root: string, origin: Span, file: string, line: number, column = 0) {
  const targetRange = new vscode.Range(line - 1, column, line - 1, column)
  return [{ originSelectionRange: range(origin), targetUri: fileUri(root, file), targetRange }]
}

/** Where a citation lands, or the file or declaration a code span names, for Ctrl+click, F12 and peek. */
async function provideDefinition(
  document: vscode.TextDocument,
  cursor: vscode.Position,
): Promise<vscode.DefinitionLink[] | undefined> {
  const repo = await opened(document)
  if (!repo) return undefined
  const { root, citations, path, paths, files } = repo
  const at = place(cursor)
  const cited = citations.citedAt(files, path, at)
  if (cited) return cited.section && definition(root, cited, cited.section.doc, cited.section.line)
  const link = citations.fileLinkAt(files, paths, path, at)
  if (link) return definition(root, link, link.path, 1)
  const symbol = citations.symbolLinkAt(files, path, at)
  if (!symbol) return undefined
  const { path: declaredIn, start } = symbol.declaration
  return definition(root, symbol, declaredIn, start.line, start.column)
}

/** Over each cited heading, rule or declaration, how often it's cited, opening its citers in peek as references do. */
async function provideCodeLenses(document: vscode.TextDocument) {
  const repo = await opened(document)
  if (!repo) return undefined
  const { root, citations, files, path } = repo
  return citations.citersIn(files, path).map(({ lead, citers }) => {
    const locations = citers.map((c) => new vscode.Location(fileUri(root, c.file), range(c)))
    return new vscode.CodeLens(range(lead), {
      title: citedCount(citers),
      command: 'editor.action.showReferences',
      arguments: [document.uri, range(lead).start, locations],
    })
  })
}

/** Each ambiguous name's forms that would link it, by where its diagnostic sits, for its quick fixes. */
const fixesAt = new Map<string, string[]>()

/** A quick fix for each form that would link an ambiguous name to one of its declarations. */
function provideCodeActions(
  document: vscode.TextDocument,
  _range: vscode.Range,
  { diagnostics: here }: vscode.CodeActionContext,
) {
  return here
    .filter((d) => d.source === 'citations' && d.code === 'ambiguous name')
    .flatMap((d) =>
      (fixesAt.get(placeKey(document.uri, d.range.start)) ?? []).map((fix) => {
        const action = new vscode.CodeAction(`Write as \`${fix}\``, vscode.CodeActionKind.QuickFix)
        action.edit = new vscode.WorkspaceEdit()
        action.edit.replace(document.uri, d.range, fix)
        action.diagnostics = [d]
        return action
      }),
    )
}

/** Underlined as VS Code underlines a link it detects, so a citation, or a code span naming a file or declaration, reads as one. */
const citationMark = vscode.window.createTextEditorDecorationType({
  textDecoration: 'underline var(--vscode-editor-foreground); text-underline-position: under',
})

/** Dotted, as the web marks what only explains itself on hover, for a lead with nothing to open. */
const citedMark = vscode.window.createTextEditorDecorationType({
  textDecoration:
    'underline dotted var(--vscode-textLink-foreground); text-underline-position: under',
})

/**
 * Marks each citation in an editor, dangling ones too, each code span naming a file or declaration,
 * and each cited lead in a doc, as its text stands.
 */
function mark(editor: vscode.TextEditor, { citations, files, path, paths }: Repo) {
  const links = [
    ...citations.citationSpans(files, path),
    ...citations.fileLinks(files, paths, path),
    ...citations.symbolLinks(files, path),
  ]
  editor.setDecorations(citationMark, links.map(range))
  // A cited declaration has its CodeLens, and its name already shows TypeScript's hover.
  const cited = inDoc(path) ? citations.citersIn(files, path) : []
  editor.setDecorations(
    citedMark,
    cited.map(({ lead }) => range(lead)),
  )
}

/** The check's problems and the names that could mean several declarations, as the Problems panel lists them. */
const diagnostics = vscode.languages.createDiagnosticCollection('citations')

/**
 * Every citable file's problems, in the repo as one editor holds it: what the check fails as an
 * error, since a commit with one fails, and an ambiguous name as information.
 */
function diagnose({ root, citations, check, files }: Repo) {
  const byFile = new Map<string, vscode.Diagnostic[]>()
  const add = (file: string, diagnostic: vscode.Diagnostic) => {
    diagnostic.source = 'citations'
    byFile.set(file, [...(byFile.get(file) ?? []), diagnostic])
  }
  // Given no git HEAD, the check leaves out its two checks against it, which pre-commit still runs.
  for (const p of check.checkCitations(files).problems) {
    const message = `${p.kind}: ${p.detail}`
    add(p.file, new vscode.Diagnostic(range(p), message, vscode.DiagnosticSeverity.Error))
  }
  fixesAt.clear()
  for (const n of citations.nameProblems(files)) {
    const message = n.fixes.length
      ? `\`${n.text}\` could name several: write ${n.fixes.join(' or ')}`
      : `\`${n.text}\` could name several, and no prefix tells them apart`
    const diagnostic = new vscode.Diagnostic(
      range(n),
      message,
      vscode.DiagnosticSeverity.Information,
    )
    diagnostic.code = 'ambiguous name'
    fixesAt.set(placeKey(fileUri(root, n.file), diagnostic.range.start), n.fixes)
    add(n.file, diagnostic)
  }
  diagnostics.clear()
  for (const [file, list] of byFile) diagnostics.set(fileUri(root, file), list)
}

/** Marks each editor showing `document` and diagnoses the repo, from one read of it. */
async function refresh(document: vscode.TextDocument) {
  const repo = await opened(document)
  if (!repo) return
  for (const editor of vscode.window.visibleTextEditors)
    if (editor.document === document) mark(editor, repo)
  diagnose(repo)
}

export function activate(context: vscode.ExtensionContext): void {
  const selector = { scheme: 'file' }
  const { window, workspace } = vscode
  const quickFixes = { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] }
  context.subscriptions.push(
    vscode.languages.registerHoverProvider(selector, { provideHover }),
    vscode.languages.registerDefinitionProvider(selector, { provideDefinition }),
    vscode.languages.registerCodeLensProvider(selector, { provideCodeLenses }),
    vscode.languages.registerCodeActionsProvider(selector, { provideCodeActions }, quickFixes),
    citationMark,
    citedMark,
    diagnostics,
  )
  const shown = (editors: readonly vscode.TextEditor[]) =>
    new Set(editors.map((e) => e.document)).forEach(refresh)
  context.subscriptions.push(
    window.onDidChangeVisibleTextEditors(shown),
    workspace.onDidChangeTextDocument(({ document }) => refresh(document)),
  )
  shown(window.visibleTextEditors)
}
