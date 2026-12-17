// Claude Code hook on prompts: says what to run instead, and withdraws what no one will answer.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { rmGuard } from './rmGuard.ts'
import { isCompound } from './simpleCommands.ts'

type Input = { session_id: string; cwd: string } & (
  | { hook_event_name: 'UserPromptSubmit'; prompt: string }
  | {
      hook_event_name: 'PermissionRequest'
      tool_name: string
      tool_input: { command?: string }
    }
)

const input = JSON.parse(readFileSync(0, 'utf8')) as Input
const minutes = 10
const awayFlag = join(tmpdir(), 'claude-away', input.session_id)
const awayNote =
  'The user is away until their next prompt: anything that would ask them is denied at once.'

/** Sets the session's away flag if the user's prompt just sent says so, or clears it. */
function markTurn(prompt: string) {
  if (/^<(agent-message|task-notification)\b/.test(prompt)) return // a background task's report
  if (!/\bafk\b/i.test(prompt)) {
    rmSync(awayFlag, { force: true })
    return
  }
  mkdirSync(dirname(awayFlag), { recursive: true })
  writeFileSync(awayFlag, '')
  console.log(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: awayNote },
    }),
  )
}

/** What to do rather than ask about a Bash command, if there's something better. */
function betterRoute(command: string): string | undefined {
  const projectDir = process.env.CLAUDE_PROJECT_DIR!
  const trash = `${projectDir.replace(/\\/g, '/')}/docs/spikes/trash/`
  const unrouted =
    ' Do not delete it another way, by `find -delete`, a truncating redirect or a script.'
  const rmRoutes = {
    temp: 'Leave it: temp folders and the scratchpad clean themselves.' + unrouted,
    spikes:
      'Leave it: the user clears docs/spikes/ themselves. If a stale output would mislead the next run, have the program that writes it overwrite it.' +
      unrouted,
    trash:
      `Move it to the trash instead, which keeps it recoverable, the reason rm asks: mkdir -p "${trash}" && mv --backup=numbered <targets> "${trash}". The user empties that folder.` +
      unrouted,
  }
  const rm = rmGuard(command, input.cwd, projectDir)
  if (rm) return rmRoutes[rm]
  if (!isCompound(command)) return undefined
  return (
    "Part of this command asks the user, and the prompt doesn't say which part. Run that part by " +
    'itself, with at most a `cd` before it and a description of what it does and why, and the ' +
    "rest separately, passing any data through a file. Drop it if it isn't needed. What asks is " +
    "most likely in .claude/settings.json's `ask` list, or a `git config` change."
  )
}

/** Waits out the time to answer, unless the user is away, then says how to carry on without one. */
async function withoutAnswer(tool: string): Promise<string> {
  const away = existsSync(awayFlag)
  // An answer given meanwhile wins, and this late output is ignored.
  if (!away) await new Promise((resolve) => setTimeout(resolve, minutes * 60_000))

  const why = away
    ? awayNote
    : `No one answered within ${minutes} minutes, so this was withdrawn: the user may be away.`
  const whereToList = 'where the final message says what needs the user'
  const messages: Record<string, string> = {
    AskUserQuestion: `${why} Go on with your recommended option, and list the question and your choice ${whereToList}, as a call for them to review.`,
    ExitPlanMode: `${why} Stay in plan mode and don't start building. End the turn saying the plan awaits approval.`,
  }
  return (
    messages[tool] ??
    `${why} Don't get the same effect another way, through a command or script the rule doesn't match. ` +
      "A different route the rule's reason wouldn't object to is fine, such as a read-only alternative: " +
      "would the user, knowing why the rule exists, approve it unasked? Otherwise do what doesn't " +
      `depend on it, and list this action and what it was for ${whereToList}.`
  )
}

if (input.hook_event_name === 'UserPromptSubmit') markTurn(input.prompt)
else {
  const { tool_name, tool_input } = input
  const route = tool_name === 'Bash' ? betterRoute(tool_input.command!) : undefined
  const decision = { behavior: 'deny', message: route ?? (await withoutAnswer(tool_name)) }
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }),
  )
}
