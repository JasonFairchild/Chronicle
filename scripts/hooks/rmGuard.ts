import { simpleCommands } from './simpleCommands.ts'

function operands(words: string[]): string[] {
  const end = words.indexOf('--')
  if (end < 0) return words.slice(1).filter((w) => !w.startsWith('-'))
  return [...words.slice(1, end).filter((w) => !w.startsWith('-')), ...words.slice(end + 1)]
}

/** A path in one spelling: forward slashes, lower case, and Git Bash's `/c/` as `c:/`. */
function normalized(path: string): string {
  return path
    .replace(/\\/g, '/')
    .replace(/^\/([a-zA-Z])\//, '$1:/')
    .replace(/\/+$/, '')
    .toLowerCase()
}

/** Whether a target is in a temp folder, which the OS or Claude Code empties on its own. */
function inTemp(target: string): boolean {
  if (/^\$\{?(TEMP|TMP|TMPDIR)\b/.test(target)) return true
  const path = normalized(target)
  return path.startsWith('/tmp/') || path.includes('/appdata/local/temp/')
}

function collapsed(path: string): string {
  const segments: string[] = []
  for (const segment of path.split('/')) {
    if (segment === '..') segments.pop()
    else if (segment !== '.' && segment !== '') segments.push(segment)
  }
  return (path.startsWith('/') ? '/' : '') + segments.join('/')
}

function absolute(target: string, cwd: string): string {
  const path = normalized(target)
  if (path.startsWith('/') || /^[a-z]:\//.test(path)) return collapsed(path)
  return collapsed(`${normalized(cwd)}/${path}`)
}

/** Why an `rm` needn't reach the user, if it needn't; one it misses still meets the `ask` rule. */
export function rmGuard(
  command: string,
  cwd: string,
  projectDir: string,
): 'temp' | 'spikes' | 'trash' | undefined {
  const targets = simpleCommands(command)
    .filter((words) => words[0] === 'rm')
    .flatMap(operands)
  if (!targets.length) return undefined
  if (targets.some(inTemp)) return 'temp'
  const paths = targets.map((target) => absolute(target, cwd))
  const project = normalized(projectDir)
  if (paths.some((path) => path.startsWith(`${project}/docs/spikes/`))) return 'spikes'
  const kept = (path: string) =>
    path.startsWith(`${project}/`) || /\/\.claude\/projects\/[^/]+\/memory\//.test(path)
  return paths.some(kept) ? 'trash' : undefined
}
