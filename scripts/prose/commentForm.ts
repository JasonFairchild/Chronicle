import { type Comment } from './comments.ts'

const endsInCitation = /(?:\.md#[\w-]+|§[A-Z]?\d[\d.]*)[).,;:]*(?:\s*(?:\*\/|-->))?$/

/** What a comment's length breaks: more than one line, one too wide, or a last one left short. */
export function formFaults({ column, text }: Pick<Comment, 'column' | 'text'>): string[] {
  const lines = text.split('\n').map((line) => line.trimEnd())
  const worded = lines
    .map((line) => line.replace(/^\s*(?:\/\/|\/?\*+(?!\/)|<!--)|(?:\*\/|-->)$/g, '').trim())
    .filter(Boolean)
  // A doc comment's summary and tags each need a line of their own, so one line each isn't long.
  const parts = worded.filter((line, i) => i === 0 || line.startsWith('@')).length
  const lineEach = text.startsWith('/**') && parts > 1 && parts === worded.length
  const faults = lines.length > 1 && !lineEach ? [`${lines.length} lines`] : []

  lines.forEach((line, i) => {
    const width = line.length + (i === 0 ? column : 0)
    if (width > (endsInCitation.test(line) ? 108 : 100)) faults.push(`${width} columns`)
  })

  const last = worded.at(-1) ?? ''
  if (worded.length > 1 && !last.startsWith('@') && last.split(/\s+/).length <= 3) {
    faults.push('last line of 3 words or fewer')
  }
  return faults
}
