// Claude Code hook: at a turn's end, sends the agent back once over each overlong comment it wrote.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { workingTree } from '../git.ts'

const input = JSON.parse(readFileSync(0, 'utf8')) as {
  session_id: string
  hook_event_name: 'UserPromptSubmit' | 'Stop'
}
const startFile = join(tmpdir(), 'claude-comments', input.session_id)
process.chdir(process.env.CLAUDE_PROJECT_DIR!)

function recordStart() {
  if (existsSync(startFile)) return // sent mid-turn, or after an interruption: the turn goes on
  mkdirSync(dirname(startFile), { recursive: true })
  writeFileSync(startFile, workingTree())
}

async function checkTurn() {
  if (!existsSync(startFile)) return // checked already this turn
  const start = readFileSync(startFile, 'utf8')
  rmSync(startFile)
  const end = workingTree()
  if (end === start) return
  // Loads TypeScript's parser, which a prompt or a turn that changed nothing needn't wait for.
  const { changedComments } = await import('../prose/changedComments.ts')
  const faulty = changedComments(start, end).filter(({ faults }) => faults.length)
  if (!faulty.length) return

  const reason =
    'These comments, added or changed since this turn began, run past one line, or past 100 columns ' +
    '(108 where a citation ends the line). For each: cut what a nearby comment or a doc already ' +
    'says, and any mention of this session (docs/CLAUDE.md §2.1). Then cut it to one line within ' +
    'those columns, unless a second line holds a reason the first cannot. Where its last line holds ' +
    'three words or fewer, shorten the comment until that line goes, rather than rewrap it. If you ' +
    'changed none, reply only that they stand. Otherwise send the whole reply again, without ' +
    `mentioning them.\n\n${faulty.map(({ entry }) => entry).join('\n\n')}`
  console.log(JSON.stringify({ decision: 'block', reason }))
}

if (input.hook_event_name === 'UserPromptSubmit') recordStart()
else await checkTurn()
