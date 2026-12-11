// Marks citations and what they cite, each hovered for the other, and code spans naming a repo file
// or declaration; a citation, a named file or a named declaration opens on Ctrl+click.
// Installed from a .vsix away from the repo, so it loads the resolver from the repo it finds.
import { existsSync } from 'node:fs'
import { dirname, extname, join, relative, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

import * as vscode from 'vscode'

import type * as Check from '../../scripts/prose/check.ts'
import type * as Citations from '../../scripts/prose/citations.ts'
import type { Place, Span } from '../../scripts/prose/comments.ts'
import type { Declaration } from '../../scripts/prose/declarations.ts'
import type * as Found from '../../scripts/prose/found.ts'
import type * as Reads from '../../scripts/prose/repo.ts'

const resolverDir = 'scripts/prose'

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
  found: {
    corpusOf: typeof Found.corpusOf
    linkOpens: typeof Found.linkOpens
  }
  citations: {
    citedAt: typeof Citations.citedAt
    citationSpans: typeof Citations.citationSpans
    citersIn: typeof Citations.citersIn
    citersOf: typeof Citations.citersOf
    lineOfId: typeof Citations.lineOfId
    citationsIn: typeof Citations.citationsIn
    fileLinks: typeof Citations.fileLinks
    fileLinkAt: typeof Citations.fileLinkAt
    symbolLinks: typeof Citations.symbolLinks
    symbolLinkAt: typeof Citations.symbolLinkAt
    nameProblems: typeof Citations.nameProblems
  }
  check: { checkCitations: typeof Check.checkCitations }
}

/** A document's repo and its path there, its resolver, and the repo as editors hold it. */
interface Repo {
  root: string
  found: Resolver['found']
  citations: Resolver['citations']
  check: Resolver['check']
  path: string
  corpus: Found.Corpus
  /** The repo as a commit holds it. `Repo.corpus` differs for an ignored file or a diff's side. */
  committable: Found.Corpus
}

/** A repo's paths and texts as on disk, kept between reads. */
interface Disk {
  paths: string[]
  texts: Map<string, string>
  /** Whether a file was created, changed or deleted since they were read. */
  stale: boolean
  watcher: vscode.FileSystemWatcher
}

/** Each repo's `Disk`, by root, as listing the repo spawns git and blocks the extension host. */
const disks = new Map<string, Disk>()

/** A `Disk` for the repo at `root`, stale until first read and each time its watcher fires. */
function watched(root: string): Disk {
  const watcher = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(root, '**/*'))
  const disk: Disk = { paths: [], texts: new Map(), stale: true, watcher }
  // Git writes its own files as it runs, and they aren't in its list.
  const changed = (uri: vscode.Uri) => {
    if (!repoPath(root, uri).startsWith('.git/')) disk.stale = true
  }
  watcher.onDidCreate(changed)
  watcher.onDidChange(changed)
  watcher.onDidDelete(changed)
  disks.set(root, disk)
  return disk
}

/** The repo at `root` as on disk, listed and read again only once something there has changed. */
function onDisk(root: string, reads: Resolver['reads']): Disk {
  const disk = disks.get(root) ?? watched(root)
  if (disk.stale) {
    disk.paths = reads.listRepo(root)
    disk.texts = reads.readRepo(root, disk.paths)
    disk.stale = false
  }
  return disk
}

/** The repo holding a document, if it has the resolver and the document is citable. */
async function opened(document: vscode.TextDocument): Promise<Repo | undefined> {
  const root = repoRoot(document.uri.fsPath)
  if (!root) return undefined
  // Cached once loaded, so a change to the resolver needs the extension host restarted.
  const load = (module: string) => import(pathToFileURL(join(root, resolverDir, module)).href)
  const reads: Resolver['reads'] = await load('repo.ts')
  const path = repoPath(root, document.uri)
  if (!reads.citable(path)) return undefined
  const { paths, texts: onDiskTexts } = onDisk(root, reads)
  const texts = new Map(onDiskTexts)
  // Every open file's buffer, as a save reaches the cache only once the watcher reports it.
  for (const open of vscode.workspace.textDocuments) {
    const at = repoPath(root, open.uri)
    if (open.uri.scheme === 'file' && texts.has(at)) texts.set(at, open.getText())
  }
  const found: Resolver['found'] = await load('found.ts')
  const committable = found.corpusOf(texts, paths)
  const text = document.getText()
  const corpus =
    texts.get(path) === text ? committable : found.corpusOf(new Map(texts).set(path, text), paths)
  const citations: Resolver['citations'] = await load('citations.ts')
  const check: Resolver['check'] = await load('check.ts')
  return { root, found, citations, check, path, corpus, committable }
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

/**
 * The citations in shown text to make links: each by id that lands, but one already a Markdown link.
 * A citation in prose fails the check, and can share its span with another.
 */
const linkable = (cited: Citations.Written[]) =>
  cited.filter(
    (c): c is Citations.Written & { section: Citations.Section } =>
      !!c.section && c.form === 'id' && !c.raw.startsWith('['),
  )

/** A place's offset in text, its lines split at `\n` as the resolver's places count them. */
const offsetOf = (text: string, { line, column }: Place) =>
  text
    .split('\n')
    .slice(0, line - 1)
    .reduce((offset, each) => offset + each.length + 1, column)

/** Each citation in shown text to link, made one opening its doc at the line it lands on. */
function citationsOpened({ root, citations, corpus }: Repo, text: string): string {
  // From the last, so each link leaves the offsets before it where they were.
  return linkable(citations.citationsIn(corpus, text)).reduceRight(
    (opened, { start, end, section }) => {
      const [from, to] = [offsetOf(text, start), offsetOf(text, end)]
      const link = fileUri(root, section.doc, section.line).toString()
      return `${opened.slice(0, from)}[${text.slice(from, to)}](${link})${opened.slice(to)}`
    },
    text,
  )
}

/** A section's citations and relative links, outside code spans, opening at the line they cite. */
function linksOpened(repo: Repo, doc: string, text: string): string {
  const { root, found, citations, corpus } = repo
  return citationsOpened(repo, text).replace(
    /`[^`\n]*`|\]\(([^)\s]+)\)/g,
    (match, href?: string) => {
      const opens = href && found.linkOpens(doc, href)
      if (!opens) return match
      const { path, fragment } = opens
      const line = fragment ? citations.lineOfId(corpus, path, fragment) : undefined
      return `](${fileUri(root, path, line).toString()})`
    },
  )
}

/** Where a citation lands, linked, then the section itself, and a rule's context below it. */
function citedHover(repo: Repo, cited: Citations.Cited) {
  const { section, context } = cited
  if (!section) return new vscode.Hover('This citation lands nowhere.', range(cited))
  const text = context ? `${section.text}\n\n---\n\n${context.text}` : section.text
  const link = lineLink(repo.root, section.doc, section.line)
  const md = new vscode.MarkdownString(`§ ${link} · ${followKey()}+click to open\n\n---\n\n`)
  md.appendMarkdown(linksOpened(repo, section.doc, text))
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
function fileHover(repo: Repo, link: Citations.FileLink) {
  const header = linkHeader('file', `[${link.path}](${fileUri(repo.root, link.path).toString()})`)
  const head = link.head && new vscode.MarkdownString(linksOpened(repo, link.path, link.head))
  return new vscode.Hover(head ? [header, head] : header, range(link))
}

/** Places this extension asks the other providers about, which it leaves to them. */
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

/** Every other provider's hover at a place, TypeScript's among them, asked without this extension answering. */
async function othersAt(uri: vscode.Uri, at: vscode.Position) {
  const key = placeKey(uri, at)
  forwarding.add(key)
  try {
    const hovers: vscode.Hover[] =
      (await vscode.commands.executeCommand('vscode.executeHoverProvider', uri, at)) ?? []
    return hovers.flatMap((h) => h.contents)
  } finally {
    forwarding.delete(key)
  }
}

/**
 * The declaration a code span names, linked, then every other hover at it: TypeScript's signature
 * and doc comment, and any other extension's, each citation in them opening where it lands.
 */
async function symbolHover(repo: Repo, link: Citations.SymbolLink) {
  const { root } = repo
  const { path, start, kind } = link.declaration
  const contents = await othersAt(
    fileUri(root, path),
    new vscode.Position(start.line - 1, start.column),
  )
  for (const part of contents)
    if (part instanceof vscode.MarkdownString) part.value = citationsOpened(repo, part.value)
  const header = linkHeader(symbolIcons[kind], lineLink(root, path, start.line))
  return new vscode.Hover([header, ...contents], range(link))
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
 * In code, a link to each citation in the hover TypeScript shows there, which has them only as text:
 * read from that hover, so a name with no doc comment of its own, as a parameter, shows none.
 */
async function useHover(document: vscode.TextDocument, cursor: vscode.Position, repo: Repo) {
  const { root, citations, corpus } = repo
  const word = document.getWordRangeAtPosition(cursor)
  if (!word) return undefined
  const parts = await othersAt(document.uri, cursor)
  const text = parts.map((p) => (p instanceof vscode.MarkdownString ? p.value : '')).join('\n\n')
  const links = linkable(citations.citationsIn(corpus, text)).map(
    ({ raw, section }) => `[${raw}](${fileUri(root, section.doc, section.line).toString()})`,
  )
  if (!links.length) return undefined
  return new vscode.Hover(
    new vscode.MarkdownString(`§ Its doc comment cites ${links.join(', ')}`),
    word,
  )
}

/**
 * What the citation under the cursor cites, else the file or declaration a code span there names,
 * else who cites the heading, rule or declaration there, else in code the citations in the hover
 * TypeScript shows: a span in a cited heading is the narrower thing hovered.
 */
async function provideHover(document: vscode.TextDocument, cursor: vscode.Position) {
  if (forwarding.has(placeKey(document.uri, cursor))) return undefined
  const repo = await opened(document)
  if (!repo) return undefined
  const { root, citations, path, corpus } = repo
  const at = place(cursor)
  const cited = citations.citedAt(corpus, path, at)
  if (cited) return citedHover(repo, cited)
  const link = citations.fileLinkAt(corpus, path, at)
  if (link) return fileHover(repo, link)
  const symbol = citations.symbolLinkAt(corpus, path, at)
  if (symbol) return symbolHover(repo, symbol)
  const citers = citations.citersOf(corpus, path, at)
  if (citers) return citersHover(root, citers)
  return inDoc(path) ? undefined : useHover(document, cursor, repo)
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
  const { root, citations, path, corpus } = repo
  const at = place(cursor)
  const cited = citations.citedAt(corpus, path, at)
  if (cited) return cited.section && definition(root, cited, cited.section.doc, cited.section.line)
  const link = citations.fileLinkAt(corpus, path, at)
  if (link) return definition(root, link, link.path, 1)
  const symbol = citations.symbolLinkAt(corpus, path, at)
  if (!symbol) return undefined
  const { path: declaredIn, start } = symbol.declaration
  return definition(root, symbol, declaredIn, start.line, start.column)
}

/** Over each cited heading, rule or declaration, how often it's cited, opening its citers in peek as references do. */
async function provideCodeLenses(document: vscode.TextDocument) {
  const repo = await opened(document)
  if (!repo) return undefined
  const { root, citations, corpus, path } = repo
  return citations.citersIn(corpus, path).map(({ lead, citers }) => {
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

function quickFix(uri: vscode.Uri, diagnostic: vscode.Diagnostic, title: string, fix: string) {
  const action = new vscode.CodeAction(title, vscode.CodeActionKind.QuickFix)
  action.edit = new vscode.WorkspaceEdit()
  action.edit.replace(uri, diagnostic.range, fix)
  action.diagnostics = [diagnostic]
  return action
}

/** A quick fix for each form that would link an ambiguous name to one of its declarations, and one removing an uncited id. */
function provideCodeActions(
  document: vscode.TextDocument,
  _range: vscode.Range,
  { diagnostics: here }: vscode.CodeActionContext,
) {
  const ours = here.filter((d) => d.source === 'citations')
  return [
    ...ours
      .filter((d) => d.code === 'ambiguous name')
      .flatMap((d) =>
        (fixesAt.get(placeKey(document.uri, d.range.start)) ?? []).map((fix) =>
          quickFix(document.uri, d, `Write as \`${fix}\``, fix),
        ),
      ),
    ...ours
      .filter((d) => d.code === 'uncited id')
      .map((d) => quickFix(document.uri, d, 'Remove the uncited id', '')),
  ]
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
function mark(editor: vscode.TextEditor, { citations, corpus, path }: Repo) {
  const links = [
    ...citations.citationSpans(corpus, path),
    ...citations.fileLinks(corpus, path),
    ...citations.symbolLinks(corpus, path),
  ]
  editor.setDecorations(citationMark, links.map(range))
  // A cited declaration has its CodeLens, and its name already shows TypeScript's hover.
  const cited = inDoc(path) ? citations.citersIn(corpus, path) : []
  editor.setDecorations(
    citedMark,
    cited.map(({ lead }) => range(lead)),
  )
}

/** The check's problems and the names that could mean several declarations, as the Problems panel lists them. */
const diagnostics = vscode.languages.createDiagnosticCollection('citations')

/**
 * The problems in each file a commit could hold, as the editor holds them: what the check fails as
 * an error, since a commit fails on it, and an ambiguous name as information.
 */
function diagnose({ root, citations, check, committable }: Repo) {
  const byFile = new Map<string, vscode.Diagnostic[]>()
  const add = (file: string, diagnostic: vscode.Diagnostic) => {
    diagnostic.source = 'citations'
    byFile.set(file, [...(byFile.get(file) ?? []), diagnostic])
  }
  // Given no git HEAD, the check leaves out its two checks against it, which pre-commit still runs.
  for (const p of check.checkCitations(committable)) {
    const diagnostic = new vscode.Diagnostic(range(p), p.detail, vscode.DiagnosticSeverity.Error)
    diagnostic.code = p.kind
    add(p.file, diagnostic)
  }
  fixesAt.clear()
  for (const n of citations.nameProblems(committable)) {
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

/** Marks each editor showing `document` and diagnoses its repo. */
async function refresh(document: vscode.TextDocument) {
  const repo = await opened(document)
  if (!repo) return
  for (const editor of vscode.window.visibleTextEditors)
    if (editor.document === document) mark(editor, repo)
  diagnose(repo)
}

/** Typing's pause before a refresh, in ms: skips keys typed steadily, short of a hover's delay. */
const typingPause = 250

/** Each typed document's refresh, waiting for typing to pause. */
const pending = new Map<vscode.TextDocument, ReturnType<typeof setTimeout>>()

/** Refreshes `document` once typing in it pauses, each change putting it off again. */
function typed(document: vscode.TextDocument) {
  clearTimeout(pending.get(document))
  const run = () => {
    pending.delete(document)
    void refresh(document)
  }
  pending.set(document, setTimeout(run, typingPause))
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
    workspace.onDidChangeTextDocument(({ document }) => typed(document)),
  )
  shown(window.visibleTextEditors)
}

/** Stops each repo's watcher, made on its first read rather than here, and each refresh waiting. */
export function deactivate(): void {
  for (const timer of pending.values()) clearTimeout(timer)
  pending.clear()
  for (const { watcher } of disks.values()) watcher.dispose()
  disks.clear()
}
