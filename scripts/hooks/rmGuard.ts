const operators = ['&&', '||', '|&', ';', '|', '&', '(', ')']
const separators = [...operators, '{', '}'] // braces group only as their own word, unlike `${TMP}`
const leadingWords = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', 'time'])

/** Index of the quote closing the one at `open`, past backslash escapes inside double quotes. */
function quoteEnd(command: string, open: number): number {
  const quote = command[open]
  let i = open + 1
  while (i < command.length && command[i] !== quote)
    i += quote === '"' && command[i] === '\\' ? 2 : 1
  return i
}

function parenEnd(command: string, open: number): number {
  let depth = 0
  for (let i = open; i < command.length; i++) {
    if (command[i] === '(') depth++
    if (command[i] === ')' && --depth === 0) return i
  }
  return command.length
}

/** Index of the first line past the bodies of the heredocs opened on the line before `start`. */
function skipHeredocBodies(command: string, start: number, delimiters: string[]): number {
  let i = start
  for (const delimiter of delimiters) {
    while (i < command.length) {
      const newline = command.indexOf('\n', i)
      const line = command.slice(i, newline < 0 ? undefined : newline)
      i = newline < 0 ? command.length : newline + 1
      if (line.trim() === delimiter) break
    }
  }
  return i
}

function withoutLeadingWords(words: string[]): string[] {
  const program = words.findIndex((w) => !leadingWords.has(w) && !/^\w+=/.test(w))
  return program < 0 ? [] : words.slice(program)
}

/** The words of each simple command, quotes removed and variables as written; heredoc bodies, comments and redirect targets dropped. */
function simpleCommands(command: string): string[][] {
  const commands: string[][] = [[]]
  const heredocs: string[] = []
  let word: string | undefined
  let redirected = false
  const endWord = () => {
    if (word === undefined) return
    if (!redirected) commands.at(-1)!.push(word)
    redirected = false
    word = undefined
  }
  const endCommand = () => {
    endWord()
    if (commands.at(-1)!.length) commands.push([])
  }
  let i = 0
  while (i < command.length) {
    const c = command[i]!
    if (c === "'" || c === '"') {
      const close = quoteEnd(command, i)
      const quoted = command.slice(i + 1, close)
      word = (word ?? '') + (c === '"' ? quoted.replace(/\\([$`"\\\n])/g, '$1') : quoted)
      i = close + 1
    } else if (c === '\\') {
      if (command[i + 1] !== '\n') word = (word ?? '') + (command[i + 1] ?? '')
      i += 2
    } else if (c === '$' && command[i + 1] === '(') {
      const close = parenEnd(command, i + 1)
      word = (word ?? '') + command.slice(i, close + 1)
      i = close + 1
    } else if (command.startsWith('<<', i) && command[i + 2] !== '<') {
      const heredoc = /^<<-?\s*(?:(['"])(.*?)\1|\\?([\w.-]+))/.exec(command.slice(i))
      if (heredoc) heredocs.push(heredoc[2] ?? heredoc[3]!)
      i += heredoc ? heredoc[0].length : 2
    } else if (c === '>' || c === '<' || (c === '&' && command[i + 1] === '>')) {
      if (word !== undefined && /^\d+$/.test(word)) word = undefined
      endWord()
      const operator = /^&?[<>]+(&\d*-?)?/.exec(command.slice(i))![0]
      redirected = true
      i += operator.length
    } else if (c === '#' && word === undefined) {
      const newline = command.indexOf('\n', i)
      i = newline < 0 ? command.length : newline
    } else if (c === '\n') {
      endCommand()
      i = skipHeredocBodies(command, i + 1, heredocs.splice(0))
    } else if (c === ' ' || c === '\t') {
      endWord()
      i++
    } else {
      const separator = (word === undefined ? separators : operators).find((s) =>
        command.startsWith(s, i),
      )
      if (separator) {
        endCommand()
        i += separator.length
      } else {
        word = (word ?? '') + c
        i++
      }
    }
  }
  endCommand()
  return commands.filter((words) => words.length).map(withoutLeadingWords)
}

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

/**
 * Why a Bash command's `rm` needn't reach the user, if it needn't: a target in a folder that
 * cleans itself, one in docs/spikes/, which the user clears, one in the project or a memory folder,
 * which a move to the trash keeps recoverable, or an `rm` in a compound command.
 * It only ever refuses, so an `rm` it misses still meets the project's `ask` rule for `rm`.
 */
export function rmGuard(
  command: string,
  cwd: string,
  projectDir: string,
): 'temp' | 'spikes' | 'trash' | 'compound' | undefined {
  const commands = simpleCommands(command)
  const targets = commands.filter((words) => words[0] === 'rm').flatMap(operands)
  if (!targets.length) return undefined
  if (targets.some(inTemp)) return 'temp'
  const paths = targets.map((target) => absolute(target, cwd))
  const project = normalized(projectDir)
  if (paths.some((path) => path.startsWith(`${project}/docs/spikes/`))) return 'spikes'
  const kept = (path: string) =>
    path.startsWith(`${project}/`) || /\/\.claude\/projects\/[^/]+\/memory\//.test(path)
  if (paths.some(kept)) return 'trash'
  return commands.length > 1 ? 'compound' : undefined
}
