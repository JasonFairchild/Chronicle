// Claude Code PreToolUse hook on Bash: asks about git config changes, not reads as a rule would.
import { readFileSync } from 'node:fs'

import { changesGitConfig } from './changesGitConfig.ts'

const input = JSON.parse(readFileSync(0, 'utf8')) as { tool_input: { command: string } }
if (changesGitConfig(input.tool_input.command)) {
  const hookSpecificOutput = {
    hookEventName: 'PreToolUse',
    permissionDecision: 'ask',
    permissionDecisionReason: "This changes git's settings, which can change what git runs.",
  }
  console.log(JSON.stringify({ hookSpecificOutput }))
}
