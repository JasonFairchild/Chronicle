/** Each changed file's new line numbers, read from a `git diff --unified=0`. */
export function newLines(diff: string): Map<string, Set<number>> {
  const changed = new Map<string, Set<number>>()
  let lines = new Set<number>()
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) lines = new Set()
    if (line.startsWith('+++ b/')) changed.set(line.slice('+++ b/'.length).trimEnd(), lines)
    const hunk = /^@@ -\S+ \+(\d+)(?:,(\d+))? @@/.exec(line)
    if (!hunk) continue
    const start = Number(hunk[1])
    for (let n = start; n < start + Number(hunk[2] ?? 1); n++) lines.add(n)
  }
  return changed
}
