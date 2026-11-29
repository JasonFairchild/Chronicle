import { describe, expect, it } from 'vitest'

import {
  checkCitations,
  citationSpans,
  citedAt,
  citedText,
  citersIn,
  citersOf,
  fileLinkAt,
  fileLinks,
  lineOfId,
  nameProblems,
  symbolLinkAt,
  symbolLinks,
} from './citations.ts'

const repo = (files: Record<string, string>) => new Map(Object.entries(files))

/** A doc with a numbered principle, its numbered rules, and an unnumbered heading. */
const guide = [
  '# Guide',
  '',
  '### <a id="fail-first"></a>4. A test must be proven to fail',
  '',
  '- <a id="never-mock"></a>**4.1 -** Never mock what is in scope. Everything runs for real.',
  '- **4.2 -** State what a test expects. Written in the test,',
  '  from the doc that decides it.',
  '',
  '## <a id="coverage"></a>Coverage',
  '',
  'Finds gaps.',
].join('\n')

describe('checkCitations', () => {
  it.each([
    ['an id in a code comment', 'src/one.ts', '// GUIDE.md#never-mock (§4.1)\nexport {}'],
    ['an id with its number in a skill', '.claude/skills/x/SKILL.md', 'GUIDE.md#never-mock (§4.1)'],
    ['a link in a doc', 'NOTES.md', '[GUIDE.md §4.1](GUIDE.md#never-mock)'],
    [
      'a citation in a template comment',
      'src/Three.vue',
      '<template><!-- GUIDE.md#coverage --><p /></template>',
    ],
    [
      'a citation broken across comment lines',
      'src/four.ts',
      '// as GUIDE.md#never-mock\n// (§4.1) says\nexport {}',
    ],
    ['a comment in a JSONC config', 'tool.jsonc', '// GUIDE.md#fail-first (§4)\n{}'],
    ['a CSS comment', 'src/main.css', '/* GUIDE.md#coverage */\n.a {}'],
    [
      'a comment in a component style',
      'src/Nine.vue',
      '<template><p /></template>\n<style>\n/* GUIDE.md#fail-first (§4) */\n</style>',
    ],
  ])('resolves %s', (_, path, text) => {
    expect(checkCitations(repo({ 'GUIDE.md': guide, [path]: text }))).toEqual({
      citations: 1,
      problems: [],
    })
  })

  it('fails a prose citation of another doc, naming the id to cite where there is one', () => {
    const notes =
      'GUIDE.md\'s §4, §4.1 and §9, GUIDE.md, "Coverage", and [GUIDE.md](GUIDE.md) §4.1.'
    const report = checkCitations(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))

    expect(report.problems.map((p) => p.detail)).toEqual([
      "GUIDE.md's §4, §4.1 and §9: cite as GUIDE.md#fail-first",
      "GUIDE.md's §4, §4.1 and §9: cite as GUIDE.md#never-mock",
      "GUIDE.md's §4, §4.1 and §9",
      'GUIDE.md](GUIDE.md) §4.1: cite as GUIDE.md#never-mock',
      'GUIDE.md, "Coverage"',
    ])
  })

  it('resolves a short citation in its own doc, and fails one it lacks', () => {
    const own = '# Own\n\n## <a id="promises"></a>2. Promises\n\nSee §2, and §7.'

    expect(checkCitations(repo({ 'OWN.md': own }))).toMatchObject({
      citations: 2,
      problems: [{ kind: 'dangling', file: 'OWN.md', start: { line: 5 }, detail: '§7' }],
    })
  })

  it('resolves a short citation by the one other doc its paragraph cites, in a doc with no numbers', () => {
    const notes = '[GUIDE.md §4](GUIDE.md#fail-first) leads, and §4.1 follows.\n\nAlone, §4.2.'
    const report = checkCitations(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))

    expect(report).toMatchObject({
      citations: 3,
      problems: [
        {
          kind: 'dangling',
          file: 'NOTES.md',
          start: { line: 3 },
          detail: '§4.2, with no one other doc cited in its paragraph',
        },
      ],
    })
  })

  it('reads a link to its own doc by name as a link, not as a short citation', () => {
    const notes = '# Notes\n\n## <a id="later"></a>Later\n\nSee [NOTES.md](NOTES.md#later).'

    expect(checkCitations(repo({ 'NOTES.md': notes }))).toEqual({
      citations: 1,
      problems: [],
    })
  })

  it('fails a short citation whose paragraph cites two other docs', () => {
    const other = '# Other\n\n## <a id="elsewhere"></a>Elsewhere'
    const notes = '[GUIDE.md §4](GUIDE.md#fail-first), [OTHER.md](OTHER.md#elsewhere), then §4.1.'
    const report = checkCitations(repo({ 'GUIDE.md': guide, 'OTHER.md': other, 'NOTES.md': notes }))

    expect(report.problems.map((p) => p.detail)).toEqual([
      '§4.1, with no one other doc cited in its paragraph',
    ])
  })

  it('fails a short citation in a numbered doc whose paragraph cites another doc with that number too', () => {
    const own = [
      '# Own',
      '## <a id="steps"></a>4. Steps',
      '## <a id="later"></a>5. Later',
      '[GUIDE.md §4.1](GUIDE.md#never-mock) holds, then §4 and §5.',
    ].join('\n')
    const report = checkCitations(repo({ 'GUIDE.md': guide, 'OWN.md': own }))

    expect(report.problems).toMatchObject([
      {
        kind: 'ambiguous',
        file: 'OWN.md',
        start: { line: 4 },
        detail: '§4 is also in GUIDE.md, cited beside it: cite the one meant by id',
      },
    ])
  })

  it('fails a short citation on a target with no id, which a renumber could not follow', () => {
    const notes = '[GUIDE.md §4](GUIDE.md#fail-first) leads, and §4.2 follows.'
    const report = checkCitations(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))

    expect(report.problems).toMatchObject([
      {
        kind: 'no id',
        file: 'NOTES.md',
        start: { line: 1 },
        detail: '§4.2 lands on a target with no id',
      },
    ])
  })

  describe('a code span across a change to the code since HEAD', () => {
    const notes =
      'Seeded by `seedRow()`, through `EntryRepository.createMany`, run by `release.ts`.'
    const repository = 'export interface EntryRepository {\n  createMany(): void\n}'
    const gitHead = repo({
      'NOTES.md': notes,
      'src/seed.ts': 'export function seedRow() {}\nexport function seedMany() {}',
      'src/repository.ts': repository,
      'scripts/release.ts': '',
    })
    const renamed = {
      'src/seed.ts': 'export function seedEntry() {}',
      'src/repository.ts': repository,
      'scripts/ship.ts': '',
    }

    it('fails one on a line unchanged since HEAD whose declaration or file is gone, not one still found', () => {
      const report = checkCitations(repo({ 'NOTES.md': notes, ...renamed }), gitHead)

      expect(report.problems).toEqual([
        {
          kind: 'name gone',
          file: 'NOTES.md',
          start: { line: 1, column: 11 },
          end: { line: 1, column: 20 },
          detail: '`seedRow()` named seedRow in src/seed.ts at HEAD, and names nothing now',
        },
        {
          kind: 'name gone',
          file: 'NOTES.md',
          start: { line: 1, column: 69 },
          end: { line: 1, column: 79 },
          detail: '`release.ts` named scripts/release.ts at HEAD, and names nothing now',
        },
      ])
    })

    it('fails one that could name several now, or whose prefix names nothing now', () => {
      const twinned = {
        'src/seed.ts': 'export function seedRow() {}',
        'src/seedMore.ts': 'export function seedRow() {}',
        'src/repository.ts': 'export interface EntryStore {\n  createMany(): void\n}',
        'scripts/release.ts': '',
        'src/release.ts': '',
      }
      const report = checkCitations(repo({ 'NOTES.md': notes, ...twinned }), gitHead)

      expect(report.problems).toEqual([
        {
          kind: 'name gone',
          file: 'NOTES.md',
          start: { line: 1, column: 11 },
          end: { line: 1, column: 20 },
          detail: '`seedRow()` named seedRow in src/seed.ts at HEAD, and could name several now',
        },
        {
          kind: 'name gone',
          file: 'NOTES.md',
          start: { line: 1, column: 32 },
          end: { line: 1, column: 58 },
          detail:
            '`EntryRepository.createMany` named EntryRepository.createMany in src/repository.ts at HEAD, and `EntryRepository` names nothing now',
        },
        {
          kind: 'name gone',
          file: 'NOTES.md',
          start: { line: 1, column: 69 },
          end: { line: 1, column: 79 },
          detail: '`release.ts` named scripts/release.ts at HEAD, and could name several now',
        },
      ])
    })

    it('fails one its file held at HEAD though its line changed, and trusts one new to its file', () => {
      const changed = 'Seeded by `seedRow()` from now on, not `seedMany()`.'
      const report = checkCitations(repo({ 'NOTES.md': changed, ...renamed }), gitHead)

      expect(report.problems).toEqual([
        {
          kind: 'name gone',
          file: 'NOTES.md',
          start: { line: 1, column: 11 },
          end: { line: 1, column: 20 },
          detail: '`seedRow()` named seedRow in src/seed.ts at HEAD, and names nothing now',
        },
      ])
    })
  })

  describe('a short citation across a renumber since HEAD', () => {
    const before = [
      '- <a id="never-mock"></a>**4.1 -** Never mock what is in scope.',
      '- <a id="state-it"></a>**4.2 -** State what a test expects.',
    ].join('\n')
    const after = [
      '- <a id="run-real"></a>**4.1 -** Run it for real.',
      '- <a id="never-mock"></a>**4.2 -** Never mock what is in scope.',
      '- <a id="state-it"></a>**4.3 -** State what a test expects.',
    ].join('\n')
    const citing = (n: string) => `[GUIDE.md §4.3](GUIDE.md#state-it) leads, and §${n} follows.`

    it('fails one on a line unchanged since HEAD that names a moved rule by its old number', () => {
      const gitHead = repo({ 'GUIDE.md': before, 'NOTES.md': citing('4.1') })
      const report = checkCitations(repo({ 'GUIDE.md': after, 'NOTES.md': citing('4.1') }), gitHead)

      expect(report.problems).toMatchObject([
        {
          kind: 'stale number',
          file: 'NOTES.md',
          start: { line: 1 },
          detail: '§4.1 was never-mock at HEAD, now §4.2',
        },
      ])
    })

    it('trusts one on a changed line, whose number was rewritten with the renumber', () => {
      const gitHead = repo({ 'GUIDE.md': before, 'NOTES.md': citing('4.1') })
      const report = checkCitations(repo({ 'GUIDE.md': after, 'NOTES.md': citing('4.2') }), gitHead)

      expect(report.problems).toEqual([])
    })

    it('fails one on a line unchanged since HEAD whose rule is gone, its number taken by another', () => {
      const removed = '- <a id="state-it"></a>**4.1 -** State what a test expects.'
      const notes = '[GUIDE.md §4.1](GUIDE.md#state-it) leads, and §4.1 follows.'
      const gitHead = repo({ 'GUIDE.md': before, 'NOTES.md': notes })
      const report = checkCitations(repo({ 'GUIDE.md': removed, 'NOTES.md': notes }), gitHead)

      expect(report.problems.map((p) => p.detail)).toEqual([
        '§4.1 was never-mock at HEAD, now gone',
      ])
    })
  })

  it('fails a citation that leaves off the number its target has', () => {
    const code = '// GUIDE.md#never-mock, and GUIDE.md#coverage\nexport {}'
    const report = checkCitations(repo({ 'GUIDE.md': guide, 'src/eleven.ts': code }))

    expect(report.problems).toMatchObject([
      {
        kind: 'missing number',
        file: 'src/eleven.ts',
        start: { line: 1 },
        detail: 'GUIDE.md#never-mock lands on §4.1',
      },
    ])
  })

  it('resolves a doc moved into docs/ by its bare name', () => {
    const notes = 'As [GUIDE.md §4.1](GUIDE.md#never-mock) says.'

    expect(checkCitations(repo({ 'docs/GUIDE.md': guide, 'docs/NOTES.md': notes }))).toEqual({
      citations: 1,
      problems: [],
    })
  })

  it('reads code only in its comments', () => {
    const code = "const label = 'GUIDE.md#nowhere' // GUIDE.md#fail-first (§4)\nexport { label }"

    expect(checkCitations(repo({ 'GUIDE.md': guide, 'src/eight.ts': code }))).toEqual({
      citations: 1,
      problems: [],
    })
  })

  it('ignores a citation in a code span, which is an example of one', () => {
    const notes = 'Cite as `GUIDE.md#nowhere`, never `GUIDE.md §9`.'

    expect(checkCitations(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))).toEqual({
      citations: 0,
      problems: [],
    })
  })

  it('fails a citation that lands nowhere, spanning it for the editor', () => {
    const report = checkCitations(
      repo({ 'GUIDE.md': guide, 'src/six.ts': '// GUIDE.md#renamed-away\nexport {}' }),
    )

    expect(report.problems).toEqual([
      {
        kind: 'dangling',
        file: 'src/six.ts',
        start: { line: 1, column: 3 },
        end: { line: 1, column: 24 },
        detail: 'GUIDE.md#renamed-away',
      },
    ])
  })

  it('fails a link whose shown number is not where its id lands', () => {
    const report = checkCitations(
      repo({ 'GUIDE.md': guide, 'NOTES.md': '[GUIDE.md §4.2](GUIDE.md#never-mock)' }),
    )

    expect(report.problems).toMatchObject([
      {
        kind: 'stale number',
        file: 'NOTES.md',
        start: { line: 1 },
        detail: '[GUIDE.md §4.2](GUIDE.md#never-mock) shows §4.2, lands on §4.1',
      },
    ])
  })

  it('fails a plain citation whose shown number is not where its id lands', () => {
    const code = '// GUIDE.md#never-mock (§4.2)\nexport {}'
    const report = checkCitations(repo({ 'GUIDE.md': guide, 'src/twelve.ts': code }))

    expect(report.problems).toMatchObject([
      {
        kind: 'stale number',
        file: 'src/twelve.ts',
        start: { line: 1 },
        detail: 'GUIDE.md#never-mock (§4.2) shows §4.2, lands on §4.1',
      },
    ])
  })

  it('fails a code file citing one target twice, but not a doc', () => {
    const twice = 'GUIDE.md#fail-first (§4), and later GUIDE.md#fail-first (§4)'
    const report = checkCitations(
      repo({ 'GUIDE.md': guide, 'src/seven.ts': `// ${twice}\nexport {}`, 'NOTES.md': twice }),
    )

    expect(report).toMatchObject({
      citations: 4,
      problems: [
        {
          kind: 'cited twice',
          file: 'src/seven.ts',
          start: { line: 1 },
          detail: 'GUIDE.md#fail-first (§4), also on line 1',
        },
      ],
    })
  })

  it('lets each /** */ note cite a rule again, since each is read alone on hover', () => {
    const code = [
      '/** Seals once (GUIDE.md#fail-first (§4)). */',
      'export function seal() {}',
      '/** Saves once (GUIDE.md#fail-first (§4)). */',
      'export function save() {}',
    ].join('\n')

    expect(checkCitations(repo({ 'GUIDE.md': guide, 'src/ten.ts': code }))).toEqual({
      citations: 2,
      problems: [],
    })
  })

  it('fails an id used twice in one doc, spanning the second lead', () => {
    const doubled = '# Doubled\n\n## <a id="same"></a>One\n\n- <a id="same"></a>**Two.**'

    expect(checkCitations(repo({ 'DOUBLED.md': doubled })).problems).toEqual([
      {
        kind: 'duplicate id',
        file: 'DOUBLED.md',
        start: { line: 5, column: 2 },
        end: { line: 5, column: 27 },
        detail: 'same, also on line 3',
      },
    ])
  })

  it('checks a plan like any doc, since it cites what holds today', () => {
    const plan = '# A plan\n\nStatus: next, step 2.\n\nGUIDE.md §4.1, then §9.'

    expect(checkCitations(repo({ 'GUIDE.md': guide, 'PLAN.md': plan })).problems).toMatchObject([
      {
        kind: 'prose citation',
        file: 'PLAN.md',
        start: { line: 5 },
        detail: 'GUIDE.md §4.1: cite as GUIDE.md#never-mock',
      },
      { kind: 'dangling', file: 'PLAN.md', start: { line: 5 }, detail: '§9' },
    ])
  })
})

describe('citedText', () => {
  const skill = '# Mechanics\n\n- <a id="mount-once"></a>**Mount once.** Per test.'
  const files = repo({ 'GUIDE.md': guide, '.claude/skills/write-x/mechanics.md': skill })

  it.each([
    ['a link to an id', '[GUIDE.md §4](GUIDE.md#fail-first)', 'GUIDE.md', 3],
    ['an id', 'GUIDE.md#never-mock', 'GUIDE.md', 5],
    ['an id with its number', 'GUIDE.md#never-mock (§4.1)', 'GUIDE.md', 5],
    ['a section number', 'GUIDE.md §4', 'GUIDE.md', 3],
    ['a numbered rule without an id', 'GUIDE.md §4.2', 'GUIDE.md', 6],
    [
      'a skill file by its repo path',
      '.claude/skills/write-x/mechanics.md#mount-once',
      '.claude/skills/write-x/mechanics.md',
      3,
    ],
  ])('lands %s on its line', (_, citation, doc, line) => {
    expect(citedText(files, citation)).toMatchObject({ doc, line })
  })

  it('prints a heading through to the next heading of its level or above', () => {
    expect(citedText(files, 'GUIDE.md#fail-first')?.text).toBe(
      [
        '### <a id="fail-first"></a>4. A test must be proven to fail',
        '',
        '- <a id="never-mock"></a>**4.1 -** Never mock what is in scope. Everything runs for real.',
        '- **4.2 -** State what a test expects. Written in the test,',
        '  from the doc that decides it.',
      ].join('\n'),
    )
  })

  it('prints a rule with its continuation lines', () => {
    expect(citedText(files, 'GUIDE.md §4.2')?.text).toBe(
      '- **4.2 -** State what a test expects. Written in the test,\n  from the doc that decides it.',
    )
  })

  it('finds a doc moved into docs/ by its bare name', () => {
    expect(citedText(repo({ 'docs/GUIDE.md': guide }), 'GUIDE.md#coverage')).toEqual({
      doc: 'docs/GUIDE.md',
      line: 9,
      text: '## <a id="coverage"></a>Coverage\n\nFinds gaps.',
    })
  })

  it('returns nothing for a citation that lands nowhere', () => {
    expect(citedText(files, 'GUIDE.md#renamed-away')).toBeUndefined()
  })
})

describe('citedAt', () => {
  const at = (path: string, text: string, line: number, column: number) =>
    citedAt(repo({ 'GUIDE.md': guide, [path]: text }), path, { line, column })

  it('finds a link from its first character to its last, and not past it', () => {
    const notes = 'See [GUIDE.md §4.1](GUIDE.md#never-mock) here.'

    expect(at('NOTES.md', notes, 1, 4)).toMatchObject({
      start: { line: 1, column: 4 },
      end: { line: 1, column: 40 },
      section: { doc: 'GUIDE.md', line: 5 },
    })
    expect(at('NOTES.md', notes, 1, 39)).toBeDefined()
    expect(at('NOTES.md', notes, 1, 40)).toBeUndefined()
  })

  it('finds a citation in a comment trailing code by its column in the file', () => {
    const code = 'const a = 1 // GUIDE.md#coverage\nexport { a }'

    expect(at('src/a.ts', code, 1, 15)).toMatchObject({
      start: { line: 1, column: 15 },
      section: { line: 9 },
    })
    expect(at('src/a.ts', code, 1, 14)).toBeUndefined()
  })

  it('finds a citation broken across comment lines from either line', () => {
    const code = '  // as GUIDE.md#never-mock\n  // (§4.1) says\nexport {}'
    const spans = { start: { line: 1, column: 8 }, end: { line: 2, column: 11 } }

    expect(at('src/b.ts', code, 1, 8)).toMatchObject(spans)
    expect(at('src/b.ts', code, 2, 6)).toMatchObject(spans)
  })

  it('gives a cited rule the section it sits in, and a cited heading none', () => {
    const notes = 'GUIDE.md#never-mock (§4.1), within GUIDE.md#fail-first (§4).'

    expect(at('NOTES.md', notes, 1, 0)).toMatchObject({
      section: { line: 5 },
      context: { doc: 'GUIDE.md', line: 3 },
    })
    const heading = at('NOTES.md', notes, 1, 40)
    expect(heading?.section).toMatchObject({ line: 3 })
    expect(heading?.context).toBeUndefined()
  })

  it("gives a nested rule its parent's lines as its context, not a sibling's", () => {
    const skill = '.claude/skills/x/SKILL.md'
    const outer = '- <a id="outer"></a>**Outer.** Holds.'
    const first = '  - <a id="first"></a>**First.** Held.'
    const second = '  - <a id="second"></a>**Second.** Held too.'
    const files = repo({
      [skill]: ['# X', '', outer, first, second].join('\n'),
      'NOTES.md': `${skill}#second`,
    })

    expect(citedAt(files, 'NOTES.md', { line: 1, column: 0 })).toMatchObject({
      section: { line: 5, text: second },
      context: { doc: skill, line: 3, text: [outer, first, second].join('\n') },
    })
  })

  it("gives a rule under the doc's title no context, since that would be the whole doc", () => {
    const files = repo({
      'SCOPE.md': '# Scope\n\n- <a id="local"></a>**Local.** Stays here.',
      'NOTES.md': 'SCOPE.md#local',
    })

    const found = citedAt(files, 'NOTES.md', { line: 1, column: 0 })
    expect(found?.section).toMatchObject({ line: 3 })
    expect(found?.context).toBeUndefined()
  })

  it('finds a citation that dangles, with no section to show', () => {
    const found = at('NOTES.md', 'GUIDE.md#moved-off', 1, 0)

    expect(found).toEqual({ start: { line: 1, column: 0 }, end: { line: 1, column: 18 } })
  })

  it('finds a short citation in its own doc', () => {
    const own = '# Scope\n\n## <a id="limits"></a>3. Limits\n\nWithin §3.'

    expect(citedAt(repo({ 'SCOPE.md': own }), 'SCOPE.md', { line: 5, column: 7 })).toEqual({
      start: { line: 5, column: 7 },
      end: { line: 5, column: 9 },
      section: { doc: 'SCOPE.md', line: 3, text: '## <a id="limits"></a>3. Limits\n\nWithin §3.' },
    })
  })

  it('reads a short citation against the one other doc its paragraph cites', () => {
    const notes = '[GUIDE.md §4](GUIDE.md#fail-first) opens; §4.2 closes.'

    expect(at('NOTES.md', notes, 1, 42)).toMatchObject({ section: { doc: 'GUIDE.md', line: 6 } })
  })
})

describe('citationSpans', () => {
  it('spans every citation in a file, whether it lands or dangles', () => {
    const notes = 'As GUIDE.md#never-mock (§4.1), not GUIDE.md#moved-off.'

    expect(citationSpans(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }), 'NOTES.md')).toEqual([
      { start: { line: 1, column: 3 }, end: { line: 1, column: 29 } },
      { start: { line: 1, column: 35 }, end: { line: 1, column: 53 } },
    ])
  })
})

describe('citersOf', () => {
  it('lists every citation of a rule, from docs and code, hovered on its number', () => {
    const files = repo({
      'GUIDE.md': guide,
      'NOTES.md': 'As [GUIDE.md §4.1](GUIDE.md#never-mock) says.',
      'src/c.ts': '// GUIDE.md#never-mock (§4.1) holds here\nexport {}',
    })

    expect(citersOf(files, 'GUIDE.md', { line: 5, column: 27 })).toEqual({
      lead: { start: { line: 5, column: 2 }, end: { line: 5, column: 34 } },
      citers: [
        {
          file: 'NOTES.md',
          raw: '[GUIDE.md §4.1](GUIDE.md#never-mock)',
          start: { line: 1, column: 3 },
          end: { line: 1, column: 39 },
        },
        {
          file: 'src/c.ts',
          raw: 'GUIDE.md#never-mock (§4.1)',
          start: { line: 1, column: 3 },
          end: { line: 1, column: 29 },
        },
      ],
    })
  })

  it("leaves a rule's bullet and text past its lead alone, and a heading's marks", () => {
    const code = '// GUIDE.md#never-mock (§4.1), unlike GUIDE.md#fail-first (§4)\nexport {}'
    const files = repo({ 'GUIDE.md': guide, 'src/d.ts': code })

    expect(citersOf(files, 'GUIDE.md', { line: 5, column: 1 })).toBeUndefined()
    expect(citersOf(files, 'GUIDE.md', { line: 5, column: 34 })).toBeUndefined()
    expect(citersOf(files, 'GUIDE.md', { line: 3, column: 2 })).toBeUndefined()
    expect(citersOf(files, 'GUIDE.md', { line: 3, column: 50 })?.citers).toHaveLength(1)
  })

  it("takes an unnumbered rule's bold as its lead", () => {
    const skill = '.claude/skills/x/SKILL.md'
    const files = repo({
      [skill]: '- <a id="mount-once"></a>**Mount once.** Per test.',
      'src/e.ts': '// .claude/skills/x/SKILL.md#mount-once, as each test does\nexport {}',
    })

    expect(citersOf(files, skill, { line: 1, column: 38 })?.lead.end.column).toBe(40)
    expect(citersOf(files, skill, { line: 1, column: 40 })).toBeUndefined()
  })

  it('finds nothing on a rule nothing cites', () => {
    expect(
      citersOf(repo({ 'GUIDE.md': guide }), 'GUIDE.md', { line: 5, column: 27 }),
    ).toBeUndefined()
  })
})

describe('citersIn', () => {
  it('lists each cited heading or rule with its lead and citers, and none nothing cites', () => {
    const code = '// GUIDE.md#never-mock (§4.1), and GUIDE.md#coverage\nexport {}'
    const files = repo({ 'GUIDE.md': guide, 'src/f.ts': code })

    expect(citersIn(files, 'GUIDE.md')).toEqual([
      {
        lead: { start: { line: 5, column: 2 }, end: { line: 5, column: 34 } },
        citers: [
          {
            file: 'src/f.ts',
            raw: 'GUIDE.md#never-mock (§4.1)',
            start: { line: 1, column: 3 },
            end: { line: 1, column: 29 },
          },
        ],
      },
      {
        lead: { start: { line: 9, column: 3 }, end: { line: 9, column: 32 } },
        citers: [
          {
            file: 'src/f.ts',
            raw: 'GUIDE.md#coverage',
            start: { line: 1, column: 35 },
            end: { line: 1, column: 52 },
          },
        ],
      },
    ])
  })

  it('lists each cited declaration in a code file by its name, from docs and comments, and none uncited', () => {
    const files = repo({
      'NOTES.md': '`build()` and `save`; `readDraft` too.',
      'src/store.ts': [
        'export function build() {}',
        'export function save() {}',
        'function readDraft() {}',
        'function idle() {}',
      ].join('\n'),
      'src/other.ts': '// Then `build`.\nexport function save() {}',
    })

    expect(citersIn(files, 'src/store.ts')).toEqual([
      {
        lead: { start: { line: 1, column: 16 }, end: { line: 1, column: 21 } },
        citers: [
          {
            file: 'NOTES.md',
            raw: '`build()`',
            start: { line: 1, column: 1 },
            end: { line: 1, column: 8 },
          },
          {
            file: 'src/other.ts',
            raw: '`build`',
            start: { line: 1, column: 9 },
            end: { line: 1, column: 14 },
          },
        ],
      },
      {
        lead: { start: { line: 3, column: 9 }, end: { line: 3, column: 18 } },
        citers: [
          {
            file: 'NOTES.md',
            raw: '`readDraft`',
            start: { line: 1, column: 23 },
            end: { line: 1, column: 32 },
          },
        ],
      },
    ])
    expect(citersOf(files, 'src/store.ts', { line: 1, column: 18 })?.citers).toHaveLength(2)
  })
})

describe('a repo edited between asks', () => {
  it("drops a heading's citers once its doc renames it, though they are unchanged", () => {
    const citer = '// PLAN.md#ship-it, before release\nexport {}'
    const before = repo({ 'PLAN.md': '# Plan\n\n## <a id="ship-it"></a>Ship', 'src/g.ts': citer })
    const after = repo({ 'PLAN.md': '# Plan\n\n## <a id="ship-later"></a>Ship', 'src/g.ts': citer })

    expect(citersOf(before, 'PLAN.md', { line: 3, column: 3 })?.citers).toHaveLength(1)
    expect(citersOf(after, 'PLAN.md', { line: 3, column: 3 })).toBeUndefined()
    expect(citedAt(after, 'src/g.ts', { line: 1, column: 3 })).toEqual({
      start: { line: 1, column: 3 },
      end: { line: 1, column: 18 },
    })
  })

  it('reads a citation of a doc added since the last ask, in a file that is unchanged', () => {
    const notes = 'Ships per RELEASE.md#cut-day.'
    const release = '# Release\n\n- <a id="cut-day"></a>**Cut day.** Tuesdays.'
    const place = { line: 1, column: 10 }

    expect(citedAt(repo({ 'NOTES.md': notes }), 'NOTES.md', place)).toBeUndefined()
    expect(
      citedAt(repo({ 'NOTES.md': notes, 'RELEASE.md': release }), 'NOTES.md', place),
    ).toMatchObject({ section: { doc: 'RELEASE.md', line: 3 } })
  })

  it('links a code span to a file added since the last ask, in a file that is unchanged', () => {
    const files = repo({ 'NOTES.md': 'Tagged by `release.ts`.' })

    expect(fileLinks(files, ['NOTES.md'], 'NOTES.md')).toEqual([])
    expect(fileLinks(files, ['NOTES.md', 'scripts/release.ts'], 'NOTES.md')).toEqual([
      { path: 'scripts/release.ts', start: { line: 1, column: 11 }, end: { line: 1, column: 21 } },
    ])
  })

  it('links a code span to a declaration added since the last ask, in a file that is unchanged', () => {
    const notes = 'Tagged by `release`.'

    expect(symbolLinks(repo({ 'NOTES.md': notes }), 'NOTES.md')).toEqual([])
    expect(
      symbolLinks(
        repo({ 'NOTES.md': notes, 'src/r.ts': 'export function release() {}' }),
        'NOTES.md',
      ),
    ).toMatchObject([{ declaration: { path: 'src/r.ts', name: 'release' } }])
  })
})

describe('lineOfId', () => {
  it("finds an id's line in a file by its repo path, and nothing for an id it lacks", () => {
    const files = repo({ 'docs/GUIDE.md': guide })

    expect(lineOfId(files, 'docs/GUIDE.md', 'never-mock')).toBe(5)
    expect(lineOfId(files, 'docs/GUIDE.md', 'renamed-away')).toBeUndefined()
  })
})

describe('fileLinks', () => {
  it('links a code span naming a repo path, or a name with its extension only one path ends in, outside fences', () => {
    const notes = [
      'See `src/a/one.ts`, `two.ts`, `Panel.vue` and `index.ts`, not `Panel`.',
      'Run `npm run x`; per `GUIDE.md#x`, `package.json`.',
      'Empty `` pairs, then `two.ts`.',
      '```',
      'edit `two.ts` here',
      '```',
    ].join('\n')
    const files = repo({
      'NOTES.md': notes,
      'src/a/one.ts': '',
      'src/b/two.ts': '',
      'src/c/Panel.vue': '',
      'src/a/index.ts': '',
      'src/b/index.ts': '',
    })

    expect(fileLinks(files, [...files.keys(), 'package.json'], 'NOTES.md')).toEqual([
      { path: 'src/a/one.ts', start: { line: 1, column: 5 }, end: { line: 1, column: 17 } },
      { path: 'src/b/two.ts', start: { line: 1, column: 21 }, end: { line: 1, column: 27 } },
      { path: 'src/c/Panel.vue', start: { line: 1, column: 31 }, end: { line: 1, column: 40 } },
      { path: 'package.json', start: { line: 2, column: 36 }, end: { line: 2, column: 48 } },
      { path: 'src/b/two.ts', start: { line: 3, column: 22 }, end: { line: 3, column: 28 } },
    ])
  })

  it("reads code's comments, never its template strings", () => {
    const files = repo({
      'src/a/one.ts': '',
      'src/d.ts': '// Mirrors `src/a/one.ts`.\nconst s = `src/a/one.ts`\nexport { s }',
    })

    expect(fileLinks(files, [...files.keys()], 'src/d.ts')).toEqual([
      { path: 'src/a/one.ts', start: { line: 1, column: 12 }, end: { line: 1, column: 24 } },
    ])
  })
})

describe('fileLinkAt', () => {
  const useThing = [
    '/** A helper. */',
    'function helper() {}',
    '',
    '/**',
    ' * Things, kept.',
    ' * Across lines.',
    ' */',
    'export function useThing() {',
    '  helper()',
    '}',
  ].join('\n')

  it.each([
    [
      "a code file's `//` header",
      'src/e.ts',
      '// Turns drafts into entries.\n// Second line.\nexport const e = 1',
      'Turns drafts into entries.\nSecond line.',
    ],
    [
      "a doc's opening, past its front matter",
      '.claude/skills/x/SKILL.md',
      '---\nname: x\n---\n\n# Skill\n\nDoes x.\n\n## Steps\n\nOne.',
      '# Skill\n\nDoes x.',
    ],
    [
      "a component script's header",
      'src/Panel.vue',
      '<script setup lang="ts">\n// Shows one entry.\nconst a = 1\n</script>\n',
      'Shows one entry.',
    ],
    [
      "the note on the export named for its file, past a helper's",
      'src/useThing.ts',
      useThing,
      'Things, kept.\nAcross lines.',
    ],
    [
      'a header and that note, both',
      'src/both.ts',
      '// Why this file.\n\n/** The class it holds. */\nexport class Both {}',
      'Why this file.\n\nThe class it holds.',
    ],
    [
      "a store's note on its `use` export, not on one only containing its name",
      'src/thingsStore.ts',
      '/** A key. */\nexport const thingsStoreKey = 1\n\n/** Things, stored. */\nexport const useThingsStore = 1',
      'Things, stored.',
    ],
    [
      'nothing from a note on another export',
      'src/f.ts',
      '/** On fs. */\nexport const fs = 1',
      undefined,
    ],
    [
      'nothing from a comment below the imports',
      'src/g.ts',
      "import x from 'y'\n// Not a header.\nexport const z = x",
      undefined,
    ],
    [
      'nothing from a `///` directive',
      'src/env.d.ts',
      '/// <reference types="vite/client" />\n',
      undefined,
    ],
  ])('gives as head %s', (_, path, text, head) => {
    const files = repo({ 'NOTES.md': `See \`${path}\`.`, [path]: text })

    const link = fileLinkAt(files, [...files.keys()], 'NOTES.md', { line: 1, column: 6 })

    expect(link?.path).toBe(path)
    expect(link?.head).toBe(head)
  })

  it("spans the code span, with no head for a file it doesn't read, and is nothing beside one", () => {
    const files = repo({ 'NOTES.md': 'Per `package.json`.' })
    const paths = [...files.keys(), 'package.json']

    expect(fileLinkAt(files, paths, 'NOTES.md', { line: 1, column: 6 })).toEqual({
      path: 'package.json',
      start: { line: 1, column: 5 },
      end: { line: 1, column: 17 },
    })
    expect(fileLinkAt(files, paths, 'NOTES.md', { line: 1, column: 2 })).toBeUndefined()
  })
})

describe('symbolLinks', () => {
  const store = [
    'export interface Store {',
    '  save(): void',
    '}',
    'export function build() {}',
  ].join('\n')
  const disk = [
    'class Disk {',
    '  save() {}',
    '}',
    '// Unlike `Store.save`, writes now.',
    'export { Disk }',
  ].join('\n')

  it('links a code span naming one declaration, as `name`, `name()` or `Container.name`', () => {
    const notes = 'Call `build()` or `build`, then `Store.save`; not `save`, nor `missing`.'
    const files = repo({ 'NOTES.md': notes, 'src/store.ts': store, 'src/disk.ts': disk })

    expect(symbolLinks(files, 'NOTES.md')).toEqual([
      {
        declaration: {
          path: 'src/store.ts',
          name: 'build',
          kind: 'function',
          exported: true,
          start: { line: 4, column: 16 },
          end: { line: 4, column: 21 },
        },
        start: { line: 1, column: 6 },
        end: { line: 1, column: 13 },
      },
      {
        declaration: {
          path: 'src/store.ts',
          name: 'build',
          kind: 'function',
          exported: true,
          start: { line: 4, column: 16 },
          end: { line: 4, column: 21 },
        },
        start: { line: 1, column: 19 },
        end: { line: 1, column: 24 },
      },
      {
        declaration: {
          path: 'src/store.ts',
          name: 'save',
          kind: 'method',
          container: 'Store',
          exported: true,
          start: { line: 2, column: 2 },
          end: { line: 2, column: 6 },
        },
        start: { line: 1, column: 33 },
        end: { line: 1, column: 43 },
      },
    ])
  })

  it("reads code's comments", () => {
    const files = repo({ 'src/store.ts': store, 'src/disk.ts': disk })

    expect(symbolLinks(files, 'src/disk.ts')).toMatchObject([
      { declaration: { path: 'src/store.ts', name: 'save' }, start: { line: 4, column: 11 } },
    ])
  })

  it('links a name declared twice to the one exported, and nothing when both are or neither is', () => {
    const files = repo({
      'NOTES.md': '`maxRows`, `pageSize`, `rowCount`',
      'src/a.ts': 'export const maxRows = 1\nconst pageSize = 1\nexport const rowCount = 1',
      'src/b.ts': 'const maxRows = 2\nconst pageSize = 2\nexport const rowCount = 2',
    })

    expect(symbolLinks(files, 'NOTES.md')).toMatchObject([
      { declaration: { path: 'src/a.ts', name: 'maxRows' }, start: { line: 1, column: 1 } },
    ])
  })

  it("links a plain word only to a module's own export, and anything else by its call or container", () => {
    const files = repo({
      'NOTES.md': '`walk`, `walk()`, `draft`, `Row.draft`, `readRow`',
      'src/a.ts':
        'function walk() {}\nexport interface Row {\n  draft: string\n}\nconst readRow = 1',
    })

    expect(symbolLinks(files, 'NOTES.md')).toMatchObject([
      { declaration: { name: 'walk' }, start: { line: 1, column: 9 } },
      { declaration: { name: 'draft', container: 'Row' }, start: { line: 1, column: 28 } },
      { declaration: { name: 'readRow' }, start: { line: 1, column: 41 } },
    ])
  })

  it("links a comment's ambiguous name to its own file's declaration, and leaves a doc's alone", () => {
    const session = [
      'export function useSession() {',
      '  function save() {}',
      '  return { save }',
      '}',
      '// Then `save()` lands, unlike `Repo.save()`.',
    ].join('\n')
    const files = repo({
      'NOTES.md': 'Per `save()`.',
      'src/session.ts': session,
      'src/repo.ts': 'export interface Repo {\n  save(): void\n}',
    })

    expect(symbolLinks(files, 'src/session.ts')).toMatchObject([
      { declaration: { path: 'src/session.ts', container: 'useSession' }, start: { column: 9 } },
      { declaration: { path: 'src/repo.ts', container: 'Repo' }, start: { column: 32 } },
    ])
    expect(symbolLinks(files, 'NOTES.md')).toEqual([])
    expect(citersIn(files, 'src/session.ts')).toMatchObject([
      { lead: { start: { line: 2, column: 11 } }, citers: [{ file: 'src/session.ts' }] },
    ])
  })
})

describe('a name written with a call site or a file before it', () => {
  const files = repo({
    'NOTES.md':
      'A bookmark reaches `drafts.addMark`, not `router.push`; `draftsStore.flush()` lands. Not `router.resolve()`.',
    'src/stores/draftsStore.ts': [
      "export const useDraftsStore = defineStore('drafts', () => {",
      '  function addMark() {}',
      '  function flush() {}',
      '  return { addMark, flush }',
      '})',
    ].join('\n'),
    'src/useSession.ts':
      'export function useSession() {\n  function flush() {}\n  return { flush }\n}',
    'scripts/routes.ts': 'function resolve() {}',
  })

  it("links a call site's member alone, past its variable, only to an export, and a member by its file's name", () => {
    expect(symbolLinks(files, 'NOTES.md')).toMatchObject([
      {
        declaration: { name: 'addMark', container: 'useDraftsStore' },
        start: { line: 1, column: 27 },
        end: { line: 1, column: 34 },
      },
      {
        declaration: { name: 'flush', path: 'src/stores/draftsStore.ts' },
        start: { line: 1, column: 57 },
        end: { line: 1, column: 76 },
      },
    ])
  })

  it("lists the call site among the member's citers, by its member", () => {
    expect(citersIn(files, 'src/stores/draftsStore.ts')).toMatchObject([
      { citers: [{ raw: '`drafts.addMark`', start: { column: 27 } }] },
      { citers: [{ raw: '`draftsStore.flush()`', start: { column: 57 } }] },
    ])
  })

  it("links a container's field written as a call to nothing, not to a function of its name elsewhere", () => {
    const fieldCalled = repo({
      'NOTES.md': 'Shown by `Row.label()`.',
      'src/row.ts': 'export interface Row {\n  label: string\n}',
      'src/format.ts': 'export function label() {}',
    })

    expect(symbolLinks(fieldCalled, 'NOTES.md')).toEqual([])
  })
})

describe('nameProblems', () => {
  it('lists an ambiguous name with each form that would link it, none for twins, not a plain word or a call of a field', () => {
    const files = repo({
      'NOTES.md': '`createMany()` or `maxRows`, not `entry` or `label()`. `twinRow` has twins.',
      'src/one/rows.ts': 'export const twinRow = 1',
      'src/two/rows.ts': 'export const twinRow = 2',
      'src/entryRepository.ts': 'export interface EntryRepository {\n  createMany(): void\n}',
      'src/dexie.ts': 'export class Dexie {\n  createMany() {}\n}',
      'src/a.ts':
        'export const maxRows = 1\nexport const entry = 1\nexport interface Row {\n  label: string\n}',
      'src/b.ts':
        'export const maxRows = 2\nexport const entry = 2\nexport interface Col {\n  label: string\n}',
    })

    expect(nameProblems(files)).toEqual([
      {
        file: 'NOTES.md',
        text: 'createMany()',
        start: { line: 1, column: 1 },
        end: { line: 1, column: 13 },
        fixes: ['EntryRepository.createMany()', 'Dexie.createMany()'],
      },
      {
        file: 'NOTES.md',
        text: 'maxRows',
        start: { line: 1, column: 19 },
        end: { line: 1, column: 26 },
        fixes: ['a.maxRows', 'b.maxRows'],
      },
      {
        file: 'NOTES.md',
        text: 'twinRow',
        start: { line: 1, column: 56 },
        end: { line: 1, column: 63 },
        fixes: [],
      },
    ])
  })
})

describe('symbolLinkAt', () => {
  it('finds the symbol link over a place, and nothing beside it', () => {
    const files = repo({ 'NOTES.md': 'Per `build`.', 'src/b.ts': 'export function build() {}' })

    expect(symbolLinkAt(files, 'NOTES.md', { line: 1, column: 7 })).toMatchObject({
      declaration: { path: 'src/b.ts', name: 'build' },
      start: { line: 1, column: 5 },
      end: { line: 1, column: 10 },
    })
    expect(symbolLinkAt(files, 'NOTES.md', { line: 1, column: 2 })).toBeUndefined()
  })
})
