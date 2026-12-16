import { describe, expect, it } from 'vitest'

import { formFaults } from './commentForm.ts'

/** A `//` comment `columns` wide that ends in `ending`. */
const wide = (columns: number, ending: string) =>
  `// ${'x'.repeat(columns - ending.length - 4)} ${ending}`

describe('formFaults', () => {
  it.each([
    ['one line', '// Steeps the tea.', []],
    ['100 columns', wide(100, 'tea.'), []],
    ['101 columns', wide(101, 'tea.'), ['101 columns']],
    ['108, ending in a numbered citation', wide(108, '(GUIDE.md#steeping (§2.1)).'), []],
    ['108, ending in an unnumbered one', wide(108, 'GUIDE.md#steeping */'), []],
    ['109, ending in a citation', wide(109, 'GUIDE.md#steeping (§2.1)'), ['109 columns']],
    ['101, its citation not at the end', wide(101, 'GUIDE.md#steeping says.'), ['101 columns']],
    ['two lines', '// Steeps the tea\n// until it is dark.', ['2 lines']],
    ['one line of text in a block', '/**\n * Steeps the tea.\n */', ['3 lines']],
    [
      'three words left on the last line',
      '/**\n * Steeps the tea until\n * it is dark.\n */',
      ['4 lines', 'last line of 3 words or fewer'],
    ],
    [
      'a last line whose words share it with the closing mark',
      '<!-- Steeps the tea\n  until dark. -->',
      ['2 lines', 'last line of 3 words or fewer'],
    ],
    ['a summary and a tag, a line each', '/**\n * Steeps.\n *\n * @param leaf loose\n */', []],
    [
      'a summary past a line, over a short tag',
      '/**\n * Steeps the tea until\n * it is as dark as that.\n * @param leaf loose\n */',
      ['5 lines'],
    ],
    [
      'a tag past a line',
      '/**\n * Steeps.\n * @param leaf Loose, never in\n *   a bag.\n */',
      ['5 lines', 'last line of 3 words or fewer'],
    ],
    [
      'a // comment whose second line opens with a package name',
      '// Nothing imports\n// @tea/kettle by its own name.',
      ['2 lines'],
    ],
    ['a tag alone in a block', '/**\n * @param leaf loose\n */', ['3 lines']],
  ])('judges %s', (_, text, faults) => {
    expect(formFaults({ column: 0, text })).toEqual(faults)
  })

  it("counts a first line's columns from where the comment starts, and a later line's whole", () => {
    expect(formFaults({ column: 20, text: wide(81, 'tea.') })).toEqual(['101 columns'])
    expect(
      formFaults({ column: 20, text: `// Steeps the tea.\n${wide(100, 'it is dark.')}` }),
    ).toEqual(['2 lines'])
  })
})
