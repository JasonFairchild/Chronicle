// Claude Code hook: withdraws a permission prompt or question nobody answers in time, or at once
// in a turn whose prompt says "afk", so a session left alone carries on.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

type Input = { session_id: string } & (
  | { hook_event_name: 'UserPromptSubmit'; prompt: string }
  | { hook_event_name: 'PermissionRequest'; tool_name: string }
)

const input = JSON.parse(readFileSync(0, 'utf8')) as Input
const minutes = 10
const awayFlag = join(tmpdir(), 'claude-away', input.session_id)

/** Sets the session's away flag if the user's prompt just sent says so, or clears it. */
function markTurn(prompt: string) {
  if (/^<(agent-message|task-notification)\b/.test(prompt)) return // a background task's report
  if (!/\bafk\b/i.test(prompt)) {
    rmSync(awayFlag, { force: true })
    return
  }
  mkdirSync(dirname(awayFlag), { recursive: true })
  writeFileSync(awayFlag, '')
  const additionalContext =
    'The user is away until their next prompt: anything that would ask them is denied at once.'
  console.log(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext },
    }),
  )
}

/** Denies the request, after the wait unless the user is away, saying how to carry on without it. */
async function withdraw(tool: string) {
  const away = existsSync(awayFlag)
  // An answer given meanwhile wins, and this late output is ignored.
  if (!away) await new Promise((resolve) => setTimeout(resolve, minutes * 60_000))

  const why = away
    ? 'The user said they are away this turn, so this was denied without asking.'
    : `No one answered within ${minutes} minutes, so this was withdrawn: the user may be away.`
  const whereToList = 'where the final message says what needs the user'
  const messages: Record<string, string> = {
    AskUserQuestion: `${why} Go on with your recommended option, and list the question and your choice ${whereToList}, as a call for them to review.`,
    ExitPlanMode: `${why} Stay in plan mode and don't start building. End the turn saying the plan awaits approval.`,
  }
  const action =
    `${why} Don't get the same effect another way, through a command or script the rule doesn't match. ` +
    "A different route the rule's reason wouldn't object to is fine, such as a read-only alternative, or " +
    'moving a file to a trash folder rather than deleting it: would the user, knowing why the rule exists, ' +
    `approve it unasked? Otherwise do what doesn't depend on it, and list this action and what it was for ${whereToList}.`

  const decision = { behavior: 'deny', message: messages[tool] ?? action }
  console.log(
    JSON.stringify({ hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } }),
  )
}

if (input.hook_event_name === 'UserPromptSubmit') markTurn(input.prompt)
else await withdraw(input.tool_name)
