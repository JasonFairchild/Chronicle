const operators = [';', '|', '&', '(', ')']
const brace = /^[{}](?=[\s;|&)]|$)/ // groups only as its own word, unlike `{a,b}.ts`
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

/** Each simple command's words, unquoted but unexpanded; no heredocs, comments or redirects. */
export function simpleCommands(command: string): string[][] {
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
      redirected = !/&[\d-]/.test(operator) // `2>&1` holds its target, so no file name follows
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
      const splits = word === undefined && brace.test(command.slice(i, i + 2))
      if (splits || operators.includes(c)) endCommand()
      else word = (word ?? '') + c
      i++
    }
  }
  endCommand()
  return commands.filter((words) => words.length).map(withoutLeadingWords)
}

/** Whether a Bash command, a `cd` before it aside, holds others, so a prompt needs parsing. */
export function isCompound(command: string): boolean {
  const commands = simpleCommands(command)
  return (
    commands.filter(([program]) => program !== 'cd').length > 1 ||
    commands.flat().some((word) => word.includes('$('))
  )
}
