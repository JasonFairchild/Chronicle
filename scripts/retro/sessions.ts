// Reads one Claude Code transcript into what a retro mines: the user's own words, each beside the
// reply it answered, and the changes to files git doesn't hold. Pure, so a spec feeds it rows.

/** What the user said: a typed prompt, the reason for rejecting a tool call, or answers. */
export interface Turn {
  /** Counted over the whole session, so a cited prompt number holds for any range extracted. */
  n: number
  at: string
  kind: 'prompt' | 'rejection' | 'answer'
  text: string
  /** The reply this answers: its final message, after its last tool call, less the size tables; for
   * a rejection or an answer, what it wrote just before the call. */
  before: string
  /** The plan or command a rejection refused, as the user saw it. */
  rejected?: string
  /** The last long reply, where `before` is too short to be what the user answers, as "go on". */
  earlier?: string
  /** The user stopped the reply before this, which says as much as the words. */
  interrupted: boolean
  /** What compacted the context since the prompt before, "auto" or "manual": the reply may have
   * lost what the session knew earlier. */
  compacted?: string
  edited: Set<string>
}

/** A write to a file the caller watches because git doesn't hold it, as memory. */
interface Change {
  at: string
  file: string
  tool: string
  text: string
}

export interface Session {
  id: string
  title: string
  turns: Turn[]
  /** Every reply's text, for finding the session that drafted a commit's message. */
  replies: { at: string; text: string }[]
  skills: Map<string, number>
  changes: Change[]
  /** Rows that aren't the user's words, counted so the totals can be checked. */
  skipped: { commands: number; notifications: number; blocked: number }
}

const SHORT_REPLY = 300
const REJECTED = 'The user provided the following reason for the rejection:'
const ANSWERED = /^(The user answered|Your questions have been answered)/
const REFUSED = "The user doesn't want to proceed with this tool use."
const BLOCKED = /^Permission (to use [\s\S]* has been denied|for this action was denied)/
const WRITES = /(^|[;&|]\s*)(rm|mv|cp|tee)\b|sed -i|writeFileSync|[^2&=]>\s*\S/

/** A reply without the size tables that close a turn, which say nothing a miner needs. */
function withoutFooter(reply: string): string {
  return reply.split(/^\| (?:file \| turn|Turn \d+) \|/m)[0].trim()
}

/** What one tool call wrote to a watched file, if it did. */
function changeOf(
  at: string,
  tool: { name: string; input?: Record<string, unknown> },
  watched: RegExp,
): Change | null {
  const input = tool.input ?? {}
  const file = String(input.file_path ?? '')
  if (['Write', 'Edit'].includes(tool.name) && watched.test(file)) {
    const text =
      tool.name === 'Write'
        ? String(input.content)
        : `- ${String(input.old_string)}\n+ ${String(input.new_string)}`
    return { at, file, tool: tool.name, text }
  }
  const command = String(input.command ?? '')
  if (tool.name === 'Bash' && watched.test(command) && WRITES.test(command))
    return { at, file: '(shell)', tool: 'Bash', text: command }
  return null
}

/** A rejected call as the user saw it, its plan or command, to read beside their reason. */
function rejectedCall(call?: { name: string; input?: Record<string, unknown> }): string {
  return call ? `${call.name}: ${String(call.input?.plan ?? call.input?.command ?? '')}` : ''
}

/** A paste marked, so it reads apart from what the user typed around it. */
function markPaste(_match: string, _id: string, body: string): string {
  return `[pasted:]\n${body.trim()}\n[end of paste]`
}

/** What a user row's text part adds to the turn, or how it's counted when it adds nothing. */
function classify(text: string): {
  add?: string
  skip?: keyof Session['skipped']
  interrupt?: true
} {
  const command = /<command-name>([^<]*)<\/command-name>/.exec(text)
  if (command) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1]?.trim()
    // A model switch configures the session; it says nothing about the work.
    return args && command[1].trim() !== '/model'
      ? { add: `${command[1].trim()} ${args}` }
      : { skip: 'commands' }
  }
  if (text.startsWith('<task-notification')) return { skip: 'notifications' }
  if (text.startsWith('[Request interrupted')) return { interrupt: true }
  const selection = /^<ide_selection>The user selected the lines (\d+) to (\d+) from (.+?):\n/.exec(
    text,
  )
  if (selection)
    return { add: `[selected lines ${selection[1]}-${selection[2]} of ${selection[3]}]` }
  if (
    /^<(local-command|system-reminder|ide_|command-)|^Caveat:|^This session is being continued/.test(
      text,
    )
  )
    return {}
  return {
    add: text.replace(
      /<pasted_content id="([^"]*)">([\s\S]*?)<\/pasted_content id="\1">/g,
      markPaste,
    ),
  }
}

/**
 * Reads a transcript's rows in order, keeping the main thread only.
 * @param watched matches paths of files git doesn't hold, whose writes are kept as changes
 */
export function readSession(id: string, jsonl: string, watched: RegExp): Session {
  const session: Session = {
    id,
    title: '',
    turns: [],
    replies: [],
    skills: new Map(),
    changes: [],
    skipped: { commands: 0, notifications: 0, blocked: 0 },
  }
  let reply = ''
  let lastLong = ''
  let interrupted = false
  let compacted: string | undefined
  let called: { name: string; input?: Record<string, unknown> } | undefined
  let beforeCall = ''
  const push = (
    at: string,
    kind: Turn['kind'],
    text: string,
    answered = reply,
    rejected?: string,
  ): void => {
    const before = withoutFooter(answered)
    session.turns.push({
      n: session.turns.length + 1,
      at,
      kind,
      text,
      before,
      rejected,
      earlier: (before.length < SHORT_REPLY && lastLong) || undefined,
      interrupted,
      compacted,
      edited: new Set(),
    })
    if (before.length >= SHORT_REPLY) lastLong = before
    reply = ''
    interrupted = false
    compacted = undefined
  }
  for (const line of jsonl.split('\n')) {
    let row
    try {
      row = JSON.parse(line)
    } catch {
      continue
    }
    if (row.type === 'ai-title') session.title = row.aiTitle
    if (row.subtype === 'compact_boundary' && !row.isSidechain)
      compacted = row.compactMetadata?.trigger ?? 'unknown'
    // What the user types while a reply runs is kept as an attachment, not a user row.
    const queued =
      row.attachment?.type === 'queued_command' && row.attachment.origin?.kind === 'human'
    const said = queued ? row.attachment.prompt : row.message?.content
    if (row.isSidechain || !said) continue
    const content = typeof said === 'string' ? [{ type: 'text', text: said }] : said
    if (!Array.isArray(content)) continue
    if (row.type === 'assistant') {
      for (const block of content) {
        if (block.type === 'text' && block.text?.trim()) {
          reply += `${block.text.trim()}\n\n`
          session.replies.push({ at: row.timestamp, text: block.text })
        }
        if (block.type !== 'tool_use') continue
        beforeCall = reply
        reply = ''
        called = block
        if (block.name === 'Skill') {
          const skill = String(block.input?.skill)
          session.skills.set(skill, (session.skills.get(skill) ?? 0) + 1)
        }
        const file = block.input?.file_path
        const current = session.turns.at(-1)
        if (current && file && ['Edit', 'Write'].includes(block.name))
          current.edited.add(String(file))
        const change = changeOf(row.timestamp, block, watched)
        if (change) session.changes.push(change)
      }
      continue
    }
    if (row.isMeta && String(said).startsWith('Stop hook feedback')) {
      // The reply it sends back was whole, and the next may say only what changed.
      const whole = withoutFooter(reply)
      if (whole.length >= SHORT_REPLY) lastLong = whole
      reply = ''
    }
    if ((row.type !== 'user' && !queued) || row.isMeta || row.isCompactSummary) continue
    const typed: string[] = []
    for (const part of content) {
      if (part.type === 'tool_result') {
        // A result opens with what the harness says: the same words further in are a tool's output.
        const text =
          typeof part.content === 'string'
            ? part.content
            : (part.content ?? []).map((c: { text?: string }) => c.text ?? '').join('\n')
        if (text.startsWith(REFUSED) && text.includes(REJECTED))
          push(
            row.timestamp,
            'rejection',
            text.slice(text.indexOf(REJECTED) + REJECTED.length).trim(),
            beforeCall,
            rejectedCall(called),
          )
        else if (ANSWERED.test(text)) push(row.timestamp, 'answer', text, beforeCall)
        else if (BLOCKED.test(text)) session.skipped.blocked++
        continue
      }
      if (part.type !== 'text' || !part.text?.trim()) continue
      const { add, skip, interrupt } = classify(part.text.trim())
      if (add) typed.push(add)
      if (skip) session.skipped[skip]++
      if (interrupt) interrupted = true
    }
    if (typed.some((t) => !t.startsWith('[selected ')))
      push(row.timestamp, 'prompt', typed.join('\n\n'))
  }
  return session
}
