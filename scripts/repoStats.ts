// Counts the repo by kind of file, as npm run stats prints it and a retro's extract keeps it.
// node scripts/repoStats.ts [from] [to] adds the change since `from`, and counts `to` in place of
// the working tree; each is a commit, or a date for the last commit before that day began.
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

import { git } from './git.ts'
import { linked } from './prose/check.ts'
import { fileComments } from './prose/comments.ts'
import { corpusOf, isCode } from './prose/found.ts'
import { listRepo, readGit, readRepo } from './prose/repo.ts'

/** The private instructions, in a private repo of their own, which a clone won't have. */
export const PERSONAL = join(homedir(), 'Projects/claude-workshop/CLAUDE.personal.md')
const DOCS = ['README', 'PRODUCT', 'AUTHORING', 'ENTRY_MODEL', 'TESTING', 'ARCHITECTURE']
const kinds = ['source', 'tests', 'tooling', 'tooling tests', 'CLAUDE.md', 'skills']
  .concat(DOCS.map((doc) => `${doc}.md`))
  .concat('plans', 'other')

/** The row a file counts in, wherever the docs sat at the time; "other" is never read. */
export function kindOf(path: string): string {
  const spec = /\.(test|cy|contract)\.ts$/.test(path)
  if (/^(src|cypress)\//.test(path))
    return spec || /^(src\/testing|cypress)\//.test(path) ? 'tests' : 'source'
  if (path.startsWith('.claude/skills/')) return 'skills'
  if (path.endsWith('.md')) {
    const name = path.slice(path.lastIndexOf('/') + 1)
    return kinds.includes(name) ? name : 'plans'
  }
  if (!isCode(path)) return 'other'
  return spec ? 'tooling tests' : 'tooling'
}

const columns = [
  'files',
  'lines',
  'comments',
  'comment lines',
  'comment %',
  'words',
  'test cases',
  'citations',
  'links',
  'file names',
  'code names',
  'ids',
] as const
type Counts = Record<(typeof columns)[number], number>

/** The short hash of a commit, or of the last one before a date. */
function commitAt(name: string): string {
  const [date, time] = /^(\d{4}-\d\d-\d\d)(T.+)?$/.exec(name)?.slice(1) ?? []
  // Git reads a bare date at the current time, and takes an impossible one, which this throws on.
  const day = date && new Date(`${date}${time ?? 'T00:00'}`).toISOString()
  const args = day
    ? ['rev-list', '-1', '--abbrev-commit', `--before=${day}`, 'HEAD']
    : ['rev-parse', '--short', '--verify', `${name}^{commit}`]
  const hash = git(...args).trim()
  if (!hash) throw new Error(`No commit before ${name}`)
  return hash
}

const none = (): Counts => Object.fromEntries(columns.map((c) => [c, 0])) as Counts

/** Each kind's counts, then their total, in one snapshot of the repo. */
function count({ paths, texts }: { paths: string[]; texts: Map<string, string> }) {
  const rows = [...kinds, 'total']
  const counts = new Map(rows.map((row) => [row, none()]))
  const filled = new Map(rows.map((row) => [row, 0])) // lines that aren't blank, for comment %
  const add = (path: string, column: keyof Counts, n: number) => {
    for (const row of [kindOf(path), 'total']) counts.get(row)![column] += n
  }
  for (const [path, text] of texts) {
    const lines = text.split('\n')
    add(path, 'files', 1)
    add(path, 'lines', lines.length - (text.endsWith('\n') ? 1 : 0))
    if (!isCode(path)) {
      add(path, 'words', text.split(/\s+/).filter(Boolean).length)
      continue
    }
    const commented = new Set<number>()
    const comments = fileComments(path, text) ?? []
    for (const { start, end } of comments)
      for (let line = start; line <= end; line++) commented.add(line)
    add(path, 'comments', comments.length)
    add(path, 'comment lines', commented.size)
    add(path, 'test cases', text.match(/^\s*it(\.\w+)*\(/gm)?.length ?? 0)
    const code = lines.filter((l) => l.trim()).length
    for (const row of [kindOf(path), 'total']) filled.set(row, filled.get(row)! + code)
  }
  const { citations, links, files, declarations, ids } = linked(corpusOf(texts, paths))
  // Each is `file: text`, but an id, which is `DOC.md#id`, or a skill file's path for DOC.md.
  const fileOf = (found: string) => found.slice(0, found.indexOf(': '))
  for (const c of citations) add(fileOf(c), 'citations', 1)
  for (const l of links) add(fileOf(l), 'links', 1)
  for (const f of files) add(fileOf(f), 'file names', 1)
  for (const d of declarations) add(fileOf(d), 'code names', 1)
  for (const id of ids) add(id.slice(0, id.indexOf('#')), 'ids', 1)
  for (const [row, c] of counts)
    c['comment %'] = Math.round((100 * c['comment lines']) / (filled.get(row) || 1))
  return counts
}

/** The counts as a Markdown table, less rows of nothing but zeros. */
function table(title: string, counts: Map<string, Counts>, show: (n: number) => string): string {
  const row = (cells: string[]) => `| ${cells.join(' | ')} |`
  const rows = [...counts].filter(([, c]) => columns.some((k) => c[k]))
  return [
    row([title, ...columns]),
    row(['---', ...columns.map(() => '--:')]),
    ...rows.map(([kind, c]) => row([kind, ...columns.map((k) => show(c[k]))])),
  ].join('\n')
}

/** The repo's counts as it stands, or at `to`, and given `from`, the change in each since it. */
export function repoStats(from?: string, to?: string): string {
  const paths = listRepo()
  const end = to && commitAt(to)
  const now = count(end ? readGit(end) : { paths, texts: readRepo('.', paths) })
  const shown = new Map(now)
  // Counted apart, past the total, as they aren't this repo's.
  if (!end && existsSync(PERSONAL)) {
    const texts = new Map([[PERSONAL, readFileSync(PERSONAL, 'utf8')]])
    shown.set('CLAUDE.personal.md', count({ paths: [], texts }).get('total')!)
  }
  const tables = [table(end ?? 'now', shown, (n) => (n ? String(n) : '–'))]
  if (from) {
    const start = commitAt(from)
    const before = count(readGit(start))
    const change = [...now].map(([row, c]): [string, Counts] => {
      const was = before.get(row)!
      return [row, Object.fromEntries(columns.map((k) => [k, c[k] - was[k]])) as Counts]
    })
    const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '–')
    tables.push(table(`since ${start}`, new Map(change), signed))
  }
  return tables.join('\n\n')
}

if (import.meta.main) console.log(repoStats(...process.argv.slice(2)))
