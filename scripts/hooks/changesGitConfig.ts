import { simpleCommands } from './simpleCommands.ts'

const readFlag = /^(--get(-\w+)*|--list|-l)$/
const scopeFlag = /^--(global|system|local|worktree|show-origin|show-scope)$/

function isChange([program, subcommand, ...args]: string[]): boolean {
  if (program !== 'git' || subcommand !== 'config') return false
  const named = args.findIndex((a) => !a.startsWith('-')) // past it, git reads a flag as a value
  const flags = named < 0 ? args : args.slice(0, named)
  const [key, ...more] = args.slice(flags.length)
  if (flags.some((a) => readFlag.test(a)) || key === 'get' || key === 'list') return false
  return key === 'edit' || more.length > 0 || !flags.every((a) => scopeFlag.test(a))
}

/** Whether a Bash command holds a `git config` not known to only read; blind inside `$(…)`. */
export const changesGitConfig = (command: string) => simpleCommands(command).some(isChange)
