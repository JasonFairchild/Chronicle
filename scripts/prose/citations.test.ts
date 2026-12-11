import { describe, expect, it } from 'vitest'

import {
  citationsIn,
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
import { corpusOf } from './found.ts'

/** @param paths Every file in the repo, where it holds more than `texts`. */
const repo = (texts: Record<string, string>, paths?: string[]) =>
  corpusOf(new Map(Object.entries(texts)), paths)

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

describe('citedText', () => {
  const skill = '# Mechanics\n\n- <a id="mount-once"></a>**Mount once.** Per test.'
  const corpus = repo({ 'GUIDE.md': guide, '.claude/skills/write-x/mechanics.md': skill })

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
    expect(citedText(corpus, citation)).toMatchObject({ doc, line })
  })

  it('prints a heading through to the next heading of its level or above', () => {
    expect(citedText(corpus, 'GUIDE.md#fail-first')?.text).toBe(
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
    expect(citedText(corpus, 'GUIDE.md §4.2')?.text).toBe(
      '- **4.2 -** State what a test expects. Written in the test,\n  from the doc that decides it.',
    )
  })

  it.each(['docs/GUIDE.md', 'docs/plans/GUIDE.md'])(
    'finds a doc moved into %s by its bare name',
    (path) => {
      expect(citedText(repo({ [path]: guide }), 'GUIDE.md#coverage')).toEqual({
        doc: path,
        line: 9,
        text: '## <a id="coverage"></a>Coverage\n\nFinds gaps.',
      })
    },
  )

  it("finds docs/CLAUDE.md past the root's stub importing it", () => {
    const corpus = repo({ 'docs/CLAUDE.md': guide, 'CLAUDE.md': '@docs/CLAUDE.md' })

    expect(citedText(corpus, 'CLAUDE.md#coverage')?.doc).toBe('docs/CLAUDE.md')
  })

  it('finds the doc, not a copy a hover opened in an ignored folder under docs/', () => {
    const corpus = repo({ 'docs/GUIDE.md': guide, 'docs/spikes/old/GUIDE.md': '# Stale copy' })

    expect(citedText(corpus, 'GUIDE.md#coverage')?.doc).toBe('docs/GUIDE.md')
  })

  it('returns nothing for a citation that lands nowhere', () => {
    expect(citedText(corpus, 'GUIDE.md#renamed-away')).toBeUndefined()
  })
})

describe('citationsIn', () => {
  const corpus = repo({ 'GUIDE.md': guide })

  it('finds each citation in a doc comment by its place in the text, with where it lands', () => {
    const comment =
      'Turns a selection into an anchor\n(GUIDE.md#never-mock (§4.1)), see GUIDE.md#coverage.'
    expect(citationsIn(corpus, comment)).toEqual([
      {
        raw: 'GUIDE.md#never-mock (§4.1)',
        form: 'id',
        start: { line: 2, column: 1 },
        end: { line: 2, column: 27 },
        section: expect.objectContaining({ doc: 'GUIDE.md', line: 5 }),
      },
      {
        raw: 'GUIDE.md#coverage',
        form: 'id',
        start: { line: 2, column: 34 },
        end: { line: 2, column: 51 },
        section: expect.objectContaining({ doc: 'GUIDE.md', line: 9 }),
      },
    ])
  })

  it('finds a dangling citation with nothing it lands on', () => {
    expect(citationsIn(corpus, 'GUIDE.md#renamed-away')).toEqual([
      {
        raw: 'GUIDE.md#renamed-away',
        form: 'id',
        start: { line: 1, column: 0 },
        end: { line: 1, column: 21 },
        section: undefined,
      },
    ])
  })

  it('tells a citation in prose from one by id', () => {
    expect(citationsIn(corpus, 'As GUIDE.md §4.1 says.')).toMatchObject([
      { raw: 'GUIDE.md §4.1', form: 'prose' },
    ])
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
    const corpus = repo({
      [skill]: ['# X', '', outer, first, second].join('\n'),
      'NOTES.md': `${skill}#second`,
    })

    expect(citedAt(corpus, 'NOTES.md', { line: 1, column: 0 })).toMatchObject({
      section: { line: 5, text: second },
      context: { doc: skill, line: 3, text: [outer, first, second].join('\n') },
    })
  })

  it("gives a rule under the doc's title no context, since that would be the whole doc", () => {
    const corpus = repo({
      'SCOPE.md': '# Scope\n\n- <a id="local"></a>**Local.** Stays here.',
      'NOTES.md': 'SCOPE.md#local',
    })

    const found = citedAt(corpus, 'NOTES.md', { line: 1, column: 0 })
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
    const corpus = repo({
      'GUIDE.md': guide,
      'NOTES.md': 'As [GUIDE.md §4.1](GUIDE.md#never-mock) says.',
      'src/c.ts': '// GUIDE.md#never-mock (§4.1) holds here\nexport {}',
    })

    expect(citersOf(corpus, 'GUIDE.md', { line: 5, column: 27 })).toEqual({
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
    const corpus = repo({ 'GUIDE.md': guide, 'src/d.ts': code })

    expect(citersOf(corpus, 'GUIDE.md', { line: 5, column: 1 })).toBeUndefined()
    expect(citersOf(corpus, 'GUIDE.md', { line: 5, column: 34 })).toBeUndefined()
    expect(citersOf(corpus, 'GUIDE.md', { line: 3, column: 2 })).toBeUndefined()
    expect(citersOf(corpus, 'GUIDE.md', { line: 3, column: 50 })?.citers).toHaveLength(1)
  })

  it("takes an unnumbered rule's bold as its lead", () => {
    const skill = '.claude/skills/x/SKILL.md'
    const corpus = repo({
      [skill]: '- <a id="mount-once"></a>**Mount once.** Per test.',
      'src/e.ts': '// .claude/skills/x/SKILL.md#mount-once, as each test does\nexport {}',
    })

    expect(citersOf(corpus, skill, { line: 1, column: 38 })?.lead.end.column).toBe(40)
    expect(citersOf(corpus, skill, { line: 1, column: 40 })).toBeUndefined()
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
    const corpus = repo({ 'GUIDE.md': guide, 'src/f.ts': code })

    expect(citersIn(corpus, 'GUIDE.md')).toEqual([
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
    const corpus = repo({
      'NOTES.md': '`build()` and `save`; `readDraft` too.',
      'src/store.ts': [
        'export function build() {}',
        'export function save() {}',
        'function readDraft() {}',
        'function idle() {}',
      ].join('\n'),
      'src/other.ts': '// Then `build`.\nexport function save() {}',
    })

    expect(citersIn(corpus, 'src/store.ts')).toEqual([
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
    expect(citersOf(corpus, 'src/store.ts', { line: 1, column: 18 })?.citers).toHaveLength(2)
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
    const texts = { 'NOTES.md': 'Tagged by `release.ts`.' }

    expect(fileLinks(repo(texts, ['NOTES.md']), 'NOTES.md')).toEqual([])
    expect(fileLinks(repo(texts, ['NOTES.md', 'scripts/release.ts']), 'NOTES.md')).toEqual([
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
    const corpus = repo({ 'docs/GUIDE.md': guide })

    expect(lineOfId(corpus, 'docs/GUIDE.md', 'never-mock')).toBe(5)
    expect(lineOfId(corpus, 'docs/GUIDE.md', 'renamed-away')).toBeUndefined()
  })
})

describe('fileLinks', () => {
  it("links each code span naming a repo file by its span, outside fences, a file it doesn't read too", () => {
    const notes = [
      'See `src/a/one.ts`, per `package.json`.',
      'Empty `` pairs, then `one.ts`.',
      '```',
      'edit `one.ts` here',
      '```',
    ].join('\n')
    const corpus = repo({ 'NOTES.md': notes, 'src/a/one.ts': '' }, [
      'NOTES.md',
      'src/a/one.ts',
      'package.json',
    ])

    expect(fileLinks(corpus, 'NOTES.md')).toEqual([
      { path: 'src/a/one.ts', start: { line: 1, column: 5 }, end: { line: 1, column: 17 } },
      { path: 'package.json', start: { line: 1, column: 25 }, end: { line: 1, column: 37 } },
      { path: 'src/a/one.ts', start: { line: 2, column: 22 }, end: { line: 2, column: 28 } },
    ])
  })

  it("reads code's comments, never its template strings", () => {
    const corpus = repo({
      'src/a/one.ts': '',
      'src/d.ts': '// Mirrors `src/a/one.ts`.\nconst s = `src/a/one.ts`\nexport { s }',
    })

    expect(fileLinks(corpus, 'src/d.ts')).toEqual([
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
      "the doc comment on the export named for its file, past a helper's",
      'src/useThing.ts',
      useThing,
      'Things, kept.\nAcross lines.',
    ],
    [
      'a header and that doc comment, both',
      'src/both.ts',
      '// Why this file.\n\n/** The class it holds. */\nexport class Both {}',
      'Why this file.\n\nThe class it holds.',
    ],
    [
      "a store's doc comment on its `use` export, not on one only containing its name",
      'src/thingsStore.ts',
      '/** A key. */\nexport const thingsStoreKey = 1\n\n/** Things, stored. */\nexport const useThingsStore = 1',
      'Things, stored.',
    ],
    [
      'nothing from a doc comment on another export',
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
    const corpus = repo({ 'NOTES.md': `See \`${path}\`.`, [path]: text })

    const link = fileLinkAt(corpus, 'NOTES.md', { line: 1, column: 6 })

    expect(link?.path).toBe(path)
    expect(link?.head).toBe(head)
  })

  it("spans the code span, with no head for a file it doesn't read, and is nothing beside one", () => {
    const corpus = repo({ 'NOTES.md': 'Per `package.json`.' }, ['NOTES.md', 'package.json'])

    expect(fileLinkAt(corpus, 'NOTES.md', { line: 1, column: 6 })).toEqual({
      path: 'package.json',
      start: { line: 1, column: 5 },
      end: { line: 1, column: 17 },
    })
    expect(fileLinkAt(corpus, 'NOTES.md', { line: 1, column: 2 })).toBeUndefined()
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

  it('links each code span naming one declaration by its span, and none naming nothing', () => {
    const notes = 'Call `build()`, not `missing`.'
    const corpus = repo({ 'NOTES.md': notes, 'src/store.ts': store, 'src/disk.ts': disk })

    expect(symbolLinks(corpus, 'NOTES.md')).toEqual([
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
    ])
  })

  it("reads code's comments", () => {
    const corpus = repo({ 'src/store.ts': store, 'src/disk.ts': disk })

    expect(symbolLinks(corpus, 'src/disk.ts')).toMatchObject([
      { declaration: { path: 'src/store.ts', name: 'save' }, start: { line: 4, column: 11 } },
    ])
  })

  it("reads a comment's name as the file it's in reads it, for its link and as a citer", () => {
    const session = [
      'export function useSession() {',
      '  function save() {}',
      '  return { save }',
      '}',
      '// Then `save()` lands.',
    ].join('\n')
    const corpus = repo({
      'src/session.ts': session,
      'src/repo.ts': 'export interface Repo {\n  save(): void\n}',
    })

    expect(symbolLinks(corpus, 'src/session.ts')).toMatchObject([
      { declaration: { path: 'src/session.ts', container: 'useSession' }, start: { column: 9 } },
    ])
    expect(citersIn(corpus, 'src/session.ts')).toMatchObject([
      { lead: { start: { line: 2, column: 11 } }, citers: [{ file: 'src/session.ts' }] },
    ])
  })
})

describe('a name written with a call site or a file before it', () => {
  const corpus = repo({
    'NOTES.md': 'A bookmark reaches `drafts.addMark`; `draftsStore.flush()` lands.',
    'src/stores/draftsStore.ts': [
      "export const useDraftsStore = defineStore('drafts', () => {",
      '  function addMark() {}',
      '  function flush() {}',
      '  return { addMark, flush }',
      '})',
    ].join('\n'),
  })

  it("links a call site's member alone, past its variable, and a member named by its file whole", () => {
    expect(symbolLinks(corpus, 'NOTES.md')).toMatchObject([
      {
        declaration: { name: 'addMark', container: 'useDraftsStore' },
        start: { line: 1, column: 27 },
        end: { line: 1, column: 34 },
      },
      {
        declaration: { name: 'flush', path: 'src/stores/draftsStore.ts' },
        start: { line: 1, column: 38 },
        end: { line: 1, column: 57 },
      },
    ])
  })

  it("lists the call site among the member's citers, by its member", () => {
    expect(citersIn(corpus, 'src/stores/draftsStore.ts')).toMatchObject([
      { citers: [{ raw: '`drafts.addMark`', start: { column: 27 } }] },
      { citers: [{ raw: '`draftsStore.flush()`', start: { column: 38 } }] },
    ])
  })
})

describe('nameProblems', () => {
  it('lists an ambiguous name with each form that would link it, none for twins, not a plain word or a call of a field', () => {
    const corpus = repo({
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

    expect(nameProblems(corpus)).toEqual([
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
    const corpus = repo({ 'NOTES.md': 'Per `build`.', 'src/b.ts': 'export function build() {}' })

    expect(symbolLinkAt(corpus, 'NOTES.md', { line: 1, column: 7 })).toMatchObject({
      declaration: { path: 'src/b.ts', name: 'build' },
      start: { line: 1, column: 5 },
      end: { line: 1, column: 10 },
    })
    expect(symbolLinkAt(corpus, 'NOTES.md', { line: 1, column: 2 })).toBeUndefined()
  })
})
