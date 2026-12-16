import { readFileSync } from 'node:fs'

import { git } from '../git.ts'
import { formFaults } from './commentForm.ts'
import { fileComments } from './comments.ts'
import { newLines } from './newLines.ts'

/**
 * Each comment added or changed between two commits or trees, headed by its place and its faults.
 *
 * @param now The working tree's own, as the comments are read from disk.
 */
export function changedComments(since: string, now: string) {
  const listed: { entry: string; faults: string[] }[] = []
  const diff = git('diff', since, now, '--unified=0', '--no-color', '--diff-filter=d')
  for (const [path, added] of newLines(diff)) {
    for (const comment of fileComments(path, readFileSync(path, 'utf8')) ?? []) {
      const { start, end, text } = comment
      const lines = Array.from({ length: end - start + 1 }, (_, offset) => start + offset)
      if (!lines.some((line) => added.has(line))) continue
      const faults = formFaults(comment)
      const where = `${path}:${start}${end > start ? `-${end}` : ''}`
      const marks = faults.length ? ` (${faults.join(', ')})` : ''
      listed.push({ entry: `${where}${marks}\n${text}`, faults })
    }
  }
  return listed
}
