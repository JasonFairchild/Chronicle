// Claude Code PreToolUse hook on Edit, Write and Bash: reminds the agent to load the skill
// governing a file it edits, until it has.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

import { bashWrites } from './bashWrites.ts'

const input = JSON.parse(readFileSync(0, 'utf8')) as {
  transcript_path?: string
  tool_input?: { file_path?: string; command?: string }
}

const { file_path, command = '' } = input.tool_input ?? {}
const paths = file_path ? [file_path] : bashWrites(command)

/** Whether git tracks or would track the file: false outside the repo, and for an ignored one. */
function checkedIn(file: string): boolean {
  return (
    spawnSync('git', ['check-ignore', '-q', file], { cwd: process.env.CLAUDE_PROJECT_DIR })
      .status === 1
  )
}

const rules = [
  {
    skill: 'write-tests',
    edits: 'a spec',
    test: (p: string) => /\.(test|cy|contract)\.ts$/.test(p),
  },
  {
    skill: 'write-docs',
    edits: 'a checked-in doc, plan or skill',
    test: (p: string) => p.endsWith('.md') && checkedIn(p),
  },
]
const governing = rules.filter(({ test }) => paths.some(test))
if (!governing.length) process.exit(0)

let transcript = ''
try {
  transcript = readFileSync(input.transcript_path ?? '', 'utf8')
} catch {
  // No transcript to read, so remind regardless.
}
// Loaded by the agent through the Skill tool, or by the user as a slash command.
const missing = governing.filter(
  ({ skill }) =>
    !transcript.includes(`"name":"Skill","input":{"skill":"${skill}"`) &&
    !transcript.includes(`<command-name>/${skill}<`),
)
if (!missing.length) process.exit(0)

const additionalContext = missing
  .map(
    ({ skill, edits }) =>
      `This edits ${edits}. Load the ${skill} skill first, whether the change is new or not.`,
  )
  .join(' ')
console.log(
  JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', additionalContext } }),
)
