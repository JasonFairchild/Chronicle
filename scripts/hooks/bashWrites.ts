/** The docs and specs a Bash command looks to write; a false match costs only a reminder. */
export function bashWrites(command: string): string[] {
  const file = /[^\s"'`;|&<>()[\]]+\.(?:md|(?:test|cy|contract)\.ts)\b/g
  const targets = command.match(/(?:>\s*|\btee\s+(?:-a\s+)?)["']?[^\s"';|&<>()]+/g) ?? []
  const edits = command.match(/\bsed\s+(?:-\w+\s+)*-\w*i.*/g) ?? []
  const script = /\b(?:write|append)File(?:Sync)?\(/.test(command) ? [command] : []
  const paths = [...targets, ...edits, ...script].flatMap((text) => text.match(file) ?? [])
  // Git reads `/c/…` as outside the repo, and `~/…` or `$VAR/…` as a file inside it.
  return [...new Set(paths)]
    .filter((path) => !/^[~$]/.test(path))
    .map((path) => path.replace(/^\/([a-z])\//i, '$1:/'))
}
