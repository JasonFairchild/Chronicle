// Condenses the Claude Code sessions in a date range into batch files a retro mines, with the
// commits, rule-file history and memory changes beside them, as the retro skill uses them.
// node scripts/retro/extract.ts --since YYYY-MM-DD [--until YYYY-MM-DD] --out docs/retros/rtN
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join, relative } from 'node:path'

import { kindOf, PERSONAL, repoStats } from '../repoStats.ts'
import { readSession, type Session, type Turn } from './sessions.ts'

const REPO = process.cwd()
const TRANSCRIPTS = join(homedir(), '.claude', 'projects', REPO.replace(/[^A-Za-z0-9]/g, '-'))
const MEMORY = join(TRANSCRIPTS, 'memory')
const WATCHED = /[\\/]memory[\\/]|CLAUDE\.personal\.md/i
const RULE_FILES = [
  'CLAUDE.md',
  'TESTING.md',
  'docs/CLAUDE.md',
  'docs/TESTING.md',
  '.claude/skills',
]
const BATCH_TOKENS = 60_000

const arg = (name: string): string | undefined => {
  const i = process.argv.indexOf(name)
  return i > 0 ? process.argv[i + 1] : undefined
}

/** Every main-session transcript, read whole; subagents' sit in subfolders and aren't listed. */
function readSessions(): Session[] {
  return readdirSync(TRANSCRIPTS)
    .filter((f) => f.endsWith('.jsonl'))
    .map((f) =>
      readSession(
        f.slice(0, -'.jsonl'.length),
        readFileSync(join(TRANSCRIPTS, f), 'utf8'),
        WATCHED,
      ),
    )
}

interface Commit {
  hash: string
  at: string
  subject: string
  body: string
  /** Lines added and deleted by kind of file. */
  lines: Record<string, [number, number]>
  assertionsRemoved: number
  session?: string
  /** "drafted": a reply in the session holds the subject, as cr drafts it; else nearest by time. */
  how?: 'drafted' | 'by time'
}

function git(...args: string[]): string {
  return execFileSync('git', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 1 << 30 })
}

/** Deleted spec lines naming an assertion: a moved or reworded one counts too. */
function removedAssertions(hash: string): number {
  const diff = git('show', '--format=', '-U0', hash, '--', '*.test.ts', '*.cy.ts', '*.contract.ts')
  return diff.split('\n').filter((l) => /^-(?!--)/.test(l) && /\b(expect|should|assert)\b/.test(l))
    .length
}

function readCommits(since: string, until: string): Commit[] {
  const log = git(
    'log',
    '--reverse',
    `--since=${since}`,
    `--until=${until}`,
    '--format=%x1e%H%x1f%cI%x1f%s%x1f%b%x1f',
    '--numstat',
  )
  return log
    .split('\x1e')
    .filter(Boolean)
    .map((chunk) => {
      const [hash, at, subject, body, numstat] = chunk.split('\x1f')
      const lines: Commit['lines'] = {}
      for (const row of (numstat ?? '').trim().split('\n').filter(Boolean)) {
        const [add, del, file] = row.split('\t')
        // A rename reads `src/{old => new}`, or `old => new`: it counts where it landed.
        const path = file
          .replace(/\{.* => (.*)\}/, '$1')
          .replace(/^.* => /, '')
          .replace('//', '/')
        const counted = (lines[kindOf(path)] ??= [0, 0])
        counted[0] += Number(add) || 0
        counted[1] += Number(del) || 0
      }
      const specs = lines.tests?.[1] || lines['tooling tests']?.[1]
      const removed = specs ? removedAssertions(hash.trim()) : 0
      return {
        hash: hash.trim(),
        at,
        subject,
        body: body.trim(),
        lines,
        assertionsRemoved: removed,
      }
    })
}

/** Puts each commit under one session, so sessions overlapping in time don't each claim it. */
function attribute(commits: Commit[], sessions: Session[]): void {
  for (const commit of commits) {
    const when = new Date(commit.at).getTime()
    const before = (at: string): boolean => new Date(at).getTime() <= when
    let best: { session: string; at: string } | undefined
    for (const s of sessions)
      for (const r of s.replies)
        if (before(r.at) && r.text.includes(commit.subject) && (!best || r.at > best.at))
          best = { session: s.id, at: r.at }
    commit.how = best ? 'drafted' : 'by time'
    if (!best)
      for (const s of sessions)
        for (const t of s.turns)
          if (before(t.at) && (!best || t.at > best.at)) best = { session: s.id, at: t.at }
    commit.session = best?.session
  }
}

/** A time in the user's zone as "2026-12-01 09:30", the form Swedish dates take. */
const local = (at: string): string => new Date(at).toLocaleString('sv-SE').slice(0, 16)

const measures = (c: Commit): string =>
  Object.entries(c.lines)
    .filter(([, [add, del]]) => add || del)
    .map(([kind, [add, del]]) => `${kind} +${add}/−${del}`)
    .join(', ')

function sessionHeader(s: Session, turns: Turn[], commits: Commit[], continued: boolean): string {
  let out = `\n\n# Session ${s.id.slice(0, 8)}${continued ? ' (continued)' : ''}: ${s.title || 'untitled'}\n\n`
  if (continued) return out
  out += `${local(turns[0].at)} to ${local(turns[turns.length - 1].at)}. `
  const skills = [...s.skills].map(([name, n]) => `${name}${n > 1 ? ` ×${n}` : ''}`).join(', ')
  out += `Skills loaded: ${skills || 'none'}. Blocked tool calls: ${s.skipped.blocked}.\n`
  for (const c of commits.filter((c) => c.session === s.id)) {
    out += `\n- Commit \`${c.hash.slice(0, 7)}\` ${local(c.at)} **${c.subject}** (${measures(c)}; assertion lines removed ${c.assertionsRemoved}; ${c.how})`
    if (c.body) out += `\n  ${c.body.replaceAll('\n', '\n  ')}`
  }
  return `${out}\n`
}

function renderTurn(t: Turn): string {
  const kind = {
    prompt: '',
    rejection: ' (rejected a tool call)',
    answer: ' (answered questions)',
  }[t.kind]
  let out = t.compacted ? `\n(compacted here, ${t.compacted})\n` : ''
  out += `\n## Prompt ${t.n}, ${local(t.at)}${kind}${t.interrupted ? ' (after interrupting)' : ''}\n\n`
  if (t.before) out += `**Reply before:**\n\n> ${t.before.replaceAll('\n', '\n> ')}\n\n`
  if (t.rejected) out += `**Rejected:**\n\n> ${t.rejected.replaceAll('\n', '\n> ')}\n\n`
  if (t.earlier) out += `**The last long reply:**\n\n> ${t.earlier.replaceAll('\n', '\n> ')}\n\n`
  out += `**User:**\n\n${t.text}\n`
  const edited = [...t.edited].map((f) => relative(REPO, f).replaceAll('\\', '/'))
  if (edited.length) out += `\n**Edited before the next prompt:** ${edited.join(', ')}\n`
  return out
}

const tokens = (text: string): number => Math.round(text.length / 4)

/** Packs sessions into batches under the token cap, splitting a long session between turns. */
function batches(sessions: Session[], inRange: (t: Turn) => boolean, commits: Commit[]): string[] {
  const done: string[] = []
  let batch = ''
  for (const s of sessions) {
    const turns = s.turns.filter(inRange)
    let header = sessionHeader(s, turns, commits, false)
    for (const t of turns) {
      const text = renderTurn(t)
      if (batch && tokens(batch + header + text) > BATCH_TOKENS) {
        done.push(batch)
        batch = ''
        if (!header) header = sessionHeader(s, turns, commits, true)
      }
      batch += header + text
      header = ''
    }
  }
  return batch ? [...done, batch] : done
}

/** Word diffs of the rule files over the range, for the run's lineage of rules. */
function rulesHistory(since: string, until: string): string {
  const log = git(
    'log',
    '--reverse',
    '-p',
    '--word-diff=plain',
    `--since=${since}`,
    `--until=${until}`,
    '--format=%n## %h %cs %s%n%n%b',
    '--',
    ...RULE_FILES,
  )
  return `# Rule files' history, ${since} to ${until}\n\nPaths: ${RULE_FILES.join(', ')}. The private instructions and memory aren't tracked: their changes are in \`untracked.md\`.\n${log}`
}

/** Writes to memory and the private instructions, from the transcripts, since git holds neither. */
function untrackedLog(sessions: Session[], since: string, until: string): string {
  const changes = sessions
    .flatMap((s) => s.changes.map((c) => ({ ...c, session: s.id.slice(0, 8) })))
    .filter((c) => c.at >= since && c.at < until)
    .sort((a, b) => a.at.localeCompare(b.at))
  let out = `# Changes git doesn't hold, ${since} to ${until}\n\nWrites to memory and the private instructions, as the transcripts show them, oldest first. \`snapshot/\` holds both as they stand now.\n`
  for (const c of changes) {
    const inClaudeFolder = relative(TRANSCRIPTS, c.file)
    const file =
      c.file === '(shell)'
        ? c.file
        : inClaudeFolder.startsWith('..')
          ? relative(REPO, c.file)
          : inClaudeFolder
    out += `\n## ${local(c.at)} ${c.session} ${c.tool} ${file.replaceAll('\\', '/')}\n\n\`\`\`\n${c.text}\n\`\`\`\n`
  }
  return out
}

function extract(since: string, until: string, stats: string, out: string): void {
  const inRange = (t: Turn): boolean => t.at >= since && t.at < until
  // The session running this, whose next run mines it from where this range ends.
  const others = readSessions().filter((s) => s.id !== process.env.CLAUDE_CODE_SESSION_ID)
  const sessions = others
    .filter((s) => s.turns.some(inRange))
    .sort((a, b) => a.turns.find(inRange)!.at.localeCompare(b.turns.find(inRange)!.at))
  const commits = readCommits(since, until)
  attribute(commits, sessions)
  mkdirSync(out, { recursive: true })
  for (const f of readdirSync(out)) if (/^batch-b\d+\.md$/.test(f)) rmSync(join(out, f))
  const parts = batches(sessions, inRange, commits)
  parts.forEach((p, i) => {
    const k = i + 1
    const header = `# Batch b${k}\n\nMine into episodes-b${k}.md beside this file, by .claude/skills/retro/episode.md, numbering episodes E${k}-1, E${k}-2 and on.\n`
    writeFileSync(join(out, `batch-b${k}.md`), header + p)
  })
  writeFileSync(join(out, 'rules-history.md'), rulesHistory(since, until))
  writeFileSync(join(out, 'untracked.md'), untrackedLog(others, since, until))
  rmSync(join(out, 'snapshot'), { recursive: true, force: true })
  if (existsSync(MEMORY)) cpSync(MEMORY, join(out, 'snapshot', 'memory'), { recursive: true })
  if (existsSync(PERSONAL)) cpSync(PERSONAL, join(out, 'snapshot', 'CLAUDE.personal.md'))

  const turns = sessions.flatMap((s) => s.turns.filter(inRange))
  const count = (kind: Turn['kind']): number => turns.filter((t) => t.kind === kind).length
  const skipped = (key: keyof Session['skipped']): number =>
    sessions.reduce((n, s) => n + s.skipped[key], 0)
  const summary = [
    `# Extract, ${since} to ${until}`,
    '',
    `Sessions ${sessions.length}. Typed prompts ${count('prompt')}, ${turns.filter((t) => t.text.includes('[pasted')).length} with a paste. Rejections with a reason ${count('rejection')}. Answers ${count('answer')}. Interruptions ${turns.filter((t) => t.interrupted).length}. Bare slash commands and model switches skipped ${skipped('commands')}, task notifications ${skipped('notifications')}. Blocked tool calls ${skipped('blocked')}. Commits ${commits.length}, ${commits.filter((c) => c.how === 'drafted').length} found by their drafted message.`,
    '',
    '## The repo, and its change since the range began',
    '',
    stats,
    '',
    '## Batches',
    '',
    ...parts.map((p, i) => `- batch-b${i + 1}.md, about ${Math.round(tokens(p) / 1000)}K tokens`),
    '',
    '## Sessions',
    '',
    ...sessions.map((s) => {
      const mine = s.turns.filter(inRange)
      return `- \`${s.id.slice(0, 8)}\` ${local(mine[0].at)}, ${mine.length} turns: ${s.title || 'untitled'}`
    }),
    '',
  ].join('\n')
  writeFileSync(join(out, 'extract.md'), summary)
  console.log(summary)
}

/** A bare date as local midnight, since the user reads days in their own time. */
const localDate = (day: string): Date => new Date(day.includes('T') ? day : `${day}T00:00`)

const since = arg('--since')
const out = arg('--out')
if (!since || !out) throw new Error('Give --since YYYY-MM-DD and --out <folder>')
const until = arg('--until')
const from = localDate(since).toISOString()
const to = until && localDate(until).toISOString()
extract(from, to ?? new Date().toISOString(), repoStats(from, to), join(REPO, out))
