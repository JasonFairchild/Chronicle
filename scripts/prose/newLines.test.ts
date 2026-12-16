import { describe, expect, it } from 'vitest'

import { newLines } from './newLines.ts'

describe('newLines', () => {
  it('gives each file its own added and changed lines, and none for lines only removed', () => {
    const diff = [
      'diff --git a/tea.ts b/tea.ts',
      '--- a/tea.ts',
      '+++ b/tea.ts',
      '@@ -2 +2 @@ steep()',
      '-old',
      '+new',
      '@@ -8,0 +9,3 @@',
      '+one',
      '+two',
      '+three',
      '@@ -20,2 +23,0 @@',
      '-gone',
      '-gone too',
      'diff --git a/cup.ts b/cup.ts',
      '--- /dev/null',
      '+++ b/cup.ts',
      '@@ -0,0 +1 @@',
      '+cup',
    ].join('\n')

    expect(newLines(diff)).toEqual(
      new Map([
        ['tea.ts', new Set([2, 9, 10, 11])],
        ['cup.ts', new Set([1])],
      ]),
    )
  })

  it('reads a name with a space, which git ends with a tab', () => {
    const diff = '--- a/green tea.ts\t\n+++ b/green tea.ts\t\n@@ -1 +1 @@\n-old\n+new'

    expect(newLines(diff)).toEqual(new Map([['green tea.ts', new Set([1])]]))
  })

  it('leaves out a name git quotes, rather than crediting its lines to the file before', () => {
    const mate = String.raw`+++ "b/mat\303\251.ts"`
    const diff = `+++ b/pot.ts\n@@ -1 +1 @@\n-old\n+new\n${mate}\n@@ -7 +7 @@\n-old\n+new`

    expect(newLines(diff)).toEqual(new Map([['pot.ts', new Set([1])]]))
  })
})
