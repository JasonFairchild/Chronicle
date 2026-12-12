// Claude Code PreToolUse hook on Bash: refuses an `rm` the user needn't be asked about, so the agent
// carries on at once rather than waiting on a prompt nobody may be there to answer.
import { readFileSync } from 'node:fs'

import { rmGuard } from './rmGuard.ts'

const input = JSON.parse(readFileSync(0, 'utf8')) as {
  cwd: string
  tool_input: { command: string }
}

const projectDir = process.env.CLAUDE_PROJECT_DIR!
const unrouted =
  ' Do not delete it another way, by `find -delete`, a truncating redirect or a script.'
const trash = `${projectDir.replace(/\\/g, '/')}/docs/spikes/trash/`
const reasons = {
  temp: 'Leave it: temp folders and the scratchpad clean themselves.' + unrouted,
  spikes:
    'Leave it: the user clears docs/spikes/ themselves. If a stale output would mislead the next run, have the program that writes it overwrite it.' +
    unrouted,
  trash:
    `Move it to the trash instead, which keeps it recoverable, the reason rm asks: mkdir -p "${trash}" && mv --backup=numbered <targets> "${trash}". The user empties that folder.` +
    unrouted,
  compound:
    'An rm prompts the user, who then has to judge the whole command. Drop it if it is cleanup; if the deletion is needed, run it as a command of its own.',
}

const kind = rmGuard(input.tool_input.command, input.cwd, projectDir)
if (kind) {
  const hookSpecificOutput = {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: reasons[kind],
  }
  console.log(JSON.stringify({ hookSpecificOutput }))
}
