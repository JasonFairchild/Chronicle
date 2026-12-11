import { describe, expect, it } from 'vitest'

import { checkCitations, linkChanges, linked } from './check.ts'
import { corpusOf } from './found.ts'

/** The check's problems, and how many links of each kind its finder found, so a clean row read some. */
function checked(texts: Map<string, string>, gitHead?: Map<string, string>, paths?: string[]) {
  const corpus = corpusOf(texts, paths)
  const counts = Object.entries(linked(corpus)).map(([kind, keys]) => [kind, keys.length])
  const problems = checkCitations(corpus, gitHead && corpusOf(gitHead))
  return { problems, counts: Object.fromEntries(counts) }
}

const repo = (texts: Record<string, string>) => new Map(Object.entries(texts))

/**
 * A doc with a numbered principle, its numbered rules, and an unnumbered heading, citing its own
 * ids at its foot so none is uncited: three citations in every count it's in.
 */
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
  '',
  'See §4, §4.1 and [Coverage](GUIDE.md#coverage).',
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
    expect(checked(repo({ 'GUIDE.md': guide, [path]: text }))).toMatchObject({
      counts: { citations: 4 },
      problems: [],
    })
  })

  it('fails a prose citation of another doc, naming the id to cite where there is one', () => {
    const notes =
      'GUIDE.md\'s §4, §4.1 and §9, GUIDE.md, "Coverage", [GUIDE.md](GUIDE.md) §4.1, and ' +
      '[GUIDE.md](GUIDE.md), "Coverage".'
    const report = checked(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))

    expect(report.problems.map((p) => p.detail)).toEqual([
      "GUIDE.md's §4, §4.1 and §9: cite as GUIDE.md#fail-first",
      "GUIDE.md's §4, §4.1 and §9: cite as GUIDE.md#never-mock",
      "GUIDE.md's §4, §4.1 and §9",
      'GUIDE.md](GUIDE.md) §4.1: cite as GUIDE.md#never-mock',
      'GUIDE.md, "Coverage"',
      'GUIDE.md](GUIDE.md), "Coverage"',
    ])
  })

  it('resolves a short citation in its own doc, and fails one it lacks', () => {
    const own = '# Own\n\n## <a id="promises"></a>2. Promises\n\nSee §2, and §7.'

    expect(checked(repo({ 'OWN.md': own }))).toMatchObject({
      counts: { citations: 2 },
      problems: [{ kind: 'dangling', file: 'OWN.md', start: { line: 5 }, detail: '§7' }],
    })
  })

  it('resolves a lettered part and its rules, and fails a link showing the wrong one', () => {
    const plan = [
      '# Plan',
      '',
      '## <a id="decided"></a>Decided',
      '',
      '### <a id="diff"></a>D1 Diff',
      '',
      '- <a id="gap"></a>**D1.1 -** A gap.',
      '',
      'See §D1 and §D1.1, [PLAN.md, "Decided"](PLAN.md#decided), and [PLAN.md §D1.2](PLAN.md#gap).',
    ].join('\n')

    expect(checked(repo({ 'PLAN.md': plan }))).toMatchObject({
      counts: { citations: 4 },
      problems: [
        {
          kind: 'stale number',
          detail: '[PLAN.md §D1.2](PLAN.md#gap) shows §D1.2, lands on §D1.1',
        },
      ],
    })
  })

  it('resolves a short citation by the one other doc its paragraph cites, in a doc with no numbers', () => {
    const notes = '[GUIDE.md §4](GUIDE.md#fail-first) leads, and §4.1 follows.\n\nAlone, §4.2.'
    const report = checked(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))

    expect(report).toMatchObject({
      counts: { citations: 6 },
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

    expect(checked(repo({ 'NOTES.md': notes }))).toMatchObject({
      counts: { citations: 1 },
      problems: [],
    })
  })

  it('fails a short citation whose paragraph cites two other docs', () => {
    const other = '# Other\n\n## <a id="elsewhere"></a>Elsewhere'
    const notes = '[GUIDE.md §4](GUIDE.md#fail-first), [OTHER.md](OTHER.md#elsewhere), then §4.1.'
    const report = checked(repo({ 'GUIDE.md': guide, 'OTHER.md': other, 'NOTES.md': notes }))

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
    const report = checked(repo({ 'GUIDE.md': guide, 'OWN.md': own }))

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
    const report = checked(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))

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
      const report = checked(repo({ 'NOTES.md': notes, ...renamed }), gitHead)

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
      const report = checked(repo({ 'NOTES.md': notes, ...twinned }), gitHead)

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
      const report = checked(repo({ 'NOTES.md': changed, ...renamed }), gitHead)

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

    it('fails one that named nothing at HEAD and now names an export as a call site or a plain word, not by its full name', () => {
      const routes = 'Routed by `router.resolve()`, read by `walk`, built by `buildRoute()`.'
      const before = repo({
        'ROUTES.md': routes,
        'src/routes.ts': 'function resolve() {}\nfunction walk() {}',
      })
      const exported = [
        'export function resolve() {}',
        'export function walk() {}',
        'export function buildRoute() {}',
      ].join('\n')
      const report = checked(repo({ 'ROUTES.md': routes, 'src/routes.ts': exported }), before)

      expect(report.problems).toEqual([
        {
          kind: 'name captured',
          file: 'ROUTES.md',
          start: { line: 1, column: 11 },
          end: { line: 1, column: 27 },
          detail:
            '`router.resolve()` named nothing at HEAD, and now names resolve in src/routes.ts',
        },
        {
          kind: 'name captured',
          file: 'ROUTES.md',
          start: { line: 1, column: 39 },
          end: { line: 1, column: 43 },
          detail: '`walk` named nothing at HEAD, and now names walk in src/routes.ts',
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
      '- **4.1 -** Run it for real.',
      '- <a id="never-mock"></a>**4.2 -** Never mock what is in scope.',
      '- <a id="state-it"></a>**4.3 -** State what a test expects.',
    ].join('\n')
    const citing = (n: string) => `[GUIDE.md §4.3](GUIDE.md#state-it) leads, and §${n} follows.`

    it('fails one on a line unchanged since HEAD that names a moved rule by its old number', () => {
      const gitHead = repo({ 'GUIDE.md': before, 'NOTES.md': citing('4.1') })
      const report = checked(repo({ 'GUIDE.md': after, 'NOTES.md': citing('4.1') }), gitHead)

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
      const report = checked(repo({ 'GUIDE.md': after, 'NOTES.md': citing('4.2') }), gitHead)

      expect(report.problems).toEqual([])
    })

    it('fails one on a line unchanged since HEAD whose rule is gone, its number taken by another', () => {
      const removed = '- <a id="state-it"></a>**4.1 -** State what a test expects.'
      const notes = '[GUIDE.md §4.1](GUIDE.md#state-it) leads, and §4.1 follows.'
      const gitHead = repo({ 'GUIDE.md': before, 'NOTES.md': notes })
      const report = checked(repo({ 'GUIDE.md': removed, 'NOTES.md': notes }), gitHead)

      expect(report.problems.map((p) => p.detail)).toEqual([
        '§4.1 was never-mock at HEAD, now gone',
      ])
    })
  })

  it('fails a citation that leaves off the number its target has', () => {
    const code = '// GUIDE.md#never-mock, and GUIDE.md#coverage\nexport {}'
    const report = checked(repo({ 'GUIDE.md': guide, 'src/eleven.ts': code }))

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

    expect(checked(repo({ 'docs/GUIDE.md': guide, 'docs/NOTES.md': notes }))).toMatchObject({
      counts: { citations: 4 },
      problems: [],
    })
  })

  it('reads code only in its comments', () => {
    const code = "const label = 'GUIDE.md#nowhere' // GUIDE.md#fail-first (§4)\nexport { label }"

    expect(checked(repo({ 'GUIDE.md': guide, 'src/eight.ts': code }))).toMatchObject({
      counts: { citations: 4 },
      problems: [],
    })
  })

  it('ignores a citation or link in a code span, double-backticked too, which is an example of one', () => {
    const notes =
      'Cite as `GUIDE.md#nowhere`, never `GUIDE.md §9`, and link as ``[`a.ts`](src/gone.ts)``.'

    expect(checked(repo({ 'GUIDE.md': guide, 'NOTES.md': notes }))).toMatchObject({
      counts: { citations: 3, links: 0 },
      problems: [],
    })
  })

  it("fails a Markdown link to a path the repo lacks, read from its file's folder or the root", () => {
    const notes = [
      '[up](../src/one.ts), [root](/src/one.ts#L2), [folder](../src/), [whole](GUIDE.md),',
      '[config](../package.json), [web](https://example.com/x), [own](#later), [here](src/one.ts).',
      '[query](../src/one.ts?plain=1), [spaced](my%20notes.md), [stray](100%.md).',
    ].join('\n')
    const paths = [
      'docs/GUIDE.md',
      'docs/NOTES.md',
      'docs/my notes.md',
      'src/one.ts',
      'package.json',
    ]
    // An open buffer git doesn't list, as an ignored file, links within itself.
    const open = '[own](#later)'
    const texts = repo({ 'docs/GUIDE.md': guide, 'docs/NOTES.md': notes, 'docs/OPEN.md': open })
    const report = checked(texts, undefined, paths)

    expect(report).toMatchObject({
      counts: { links: 12 },
      problems: [
        {
          kind: 'broken link',
          file: 'docs/NOTES.md',
          start: { line: 2, column: 72 },
          end: { line: 2, column: 90 },
          detail: 'src/one.ts opens nothing',
        },
        {
          kind: 'broken link',
          start: { line: 3, column: 57 },
          end: { line: 3, column: 73 },
          detail: '100%.md opens nothing',
        },
      ],
    })
  })

  it('fails a citation that lands nowhere, spanning it for the editor', () => {
    const report = checked(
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
    const report = checked(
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
    const report = checked(repo({ 'GUIDE.md': guide, 'src/twelve.ts': code }))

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
    const report = checked(
      repo({ 'GUIDE.md': guide, 'src/seven.ts': `// ${twice}\nexport {}`, 'NOTES.md': twice }),
    )

    expect(report).toMatchObject({
      counts: { citations: 7 },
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

  it('lets each doc comment cite a rule again, since each is read alone on hover', () => {
    const code = [
      '/** Seals once (GUIDE.md#fail-first (§4)). */',
      'export function seal() {}',
      '/** Saves once (GUIDE.md#fail-first (§4)). */',
      'export function save() {}',
    ].join('\n')

    expect(checked(repo({ 'GUIDE.md': guide, 'src/ten.ts': code }))).toMatchObject({
      counts: { citations: 5 },
      problems: [],
    })
  })

  it('fails an id used twice in one doc, spanning the second lead, which no citation can reach', () => {
    const doubled = [
      '# Doubled',
      '',
      '## <a id="same"></a>One',
      '',
      '- <a id="same"></a>**Two.**',
      '',
      'See [One](DOUBLED.md#same).',
    ].join('\n')

    expect(checked(repo({ 'DOUBLED.md': doubled })).problems).toEqual([
      {
        kind: 'duplicate id',
        file: 'DOUBLED.md',
        start: { line: 5, column: 2 },
        end: { line: 5, column: 27 },
        detail: 'same, also on line 3',
      },
      {
        kind: 'uncited id',
        file: 'DOUBLED.md',
        start: { line: 5, column: 2 },
        end: { line: 5, column: 19 },
        detail: 'same is cited nowhere',
      },
    ])
  })

  it('fails a doc sharing its bare name with another, once, spanning its first line', () => {
    const texts = repo({ 'docs/plans/GUIDE.md': '# Guide plan\n\nLater.', 'docs/GUIDE.md': guide })

    expect(checked(texts).problems).toEqual([
      {
        kind: 'duplicate doc name',
        file: 'docs/plans/GUIDE.md',
        start: { line: 1, column: 0 },
        end: { line: 1, column: 12 },
        detail: "GUIDE.md is also docs/GUIDE.md's name: rename one, as a citation reaches only one",
      },
    ])
  })

  it('checks a plan like any doc, since it cites what holds today', () => {
    const plan = '# A plan\n\nStatus: next, step 2.\n\nGUIDE.md §4.1, then §9.'

    expect(checked(repo({ 'GUIDE.md': guide, 'PLAN.md': plan })).problems).toMatchObject([
      {
        kind: 'prose citation',
        file: 'PLAN.md',
        start: { line: 5 },
        detail: 'GUIDE.md §4.1: cite as GUIDE.md#never-mock',
      },
      { kind: 'dangling', file: 'PLAN.md', start: { line: 5 }, detail: '§9' },
    ])
  })

  it('fails an id nothing cites, spanning its anchor', () => {
    const lone =
      '# Lone\n\n## <a id="kept"></a>2. Kept\n\n## <a id="orphan"></a>3. Orphan\n\nSee §2.'

    expect(checked(repo({ 'LONE.md': lone }))).toMatchObject({
      counts: { citations: 1 },
      problems: [
        {
          kind: 'uncited id',
          file: 'LONE.md',
          start: { line: 5, column: 3 },
          end: { line: 5, column: 22 },
          detail: 'orphan is cited nowhere',
        },
      ],
    })
  })

  it('counts a citation of any form as citing its id, a short one included, wherever its doc lives', () => {
    const rules = [
      '# Rules',
      '## <a id="opening"></a>1. Opening',
      '- <a id="clause"></a>**1.1 -** A clause.',
      '## <a id="appendix"></a>Appendix',
      '## <a id="stray"></a>Stray',
    ].join('\n')
    const self = '# Self\n\n## <a id="aims"></a>2. Aims\n\nSee §2.'
    const skill = '# A skill\n\n## <a id="step"></a>Step'
    const notes = '[RULES.md §1](RULES.md#opening) leads, and §1.1 follows.'
    const code = '// RULES.md#appendix, and .claude/skills/x/SKILL.md#step\nexport {}'
    const texts = {
      'docs/RULES.md': rules,
      'SELF.md': self,
      '.claude/skills/x/SKILL.md': skill,
      'NOTES.md': notes,
      'src/two.ts': code,
    }

    expect(checked(repo(texts)).problems).toEqual([
      {
        kind: 'uncited id',
        file: 'docs/RULES.md',
        start: { line: 5, column: 3 },
        end: { line: 5, column: 21 },
        detail: 'stray is cited nowhere',
      },
    ])
  })
})

describe('linked', () => {
  it("lists each kind of link, a file named among all the repo holds, and ids by doc's bare name", () => {
    const rules = [
      '# Rules\n\n## <a id="kept"></a>Kept\n',
      'See [RULES.md](RULES.md#kept), `seed.ts`, `package.json`, `seedRow()` and [the seed](/src/seed.ts).',
    ].join('\n')
    const texts = repo({ 'docs/RULES.md': rules, 'src/seed.ts': 'export function seedRow() {}' })

    expect(linked(corpusOf(texts, ['docs/RULES.md', 'src/seed.ts', 'package.json']))).toEqual({
      citations: ['docs/RULES.md: [RULES.md](RULES.md#kept)'],
      links: ['docs/RULES.md: /src/seed.ts'],
      files: ['docs/RULES.md: seed.ts', 'docs/RULES.md: package.json'],
      declarations: ['docs/RULES.md: seedRow()'],
      ids: ['RULES.md#kept'],
    })
  })
})

describe('linkChanges', () => {
  it('counts what came and went of each kind, a twin and a move included, and names each id', () => {
    const before = {
      citations: ['A.md: x', 'A.md: x'],
      links: ['A.md: y'],
      files: [],
      declarations: ['A.md: f'],
      ids: ['A.md#a'],
    }
    const now = { ...before, citations: ['A.md: x'], links: ['B.md: y'], ids: ['B.md#b'] }

    expect(linkChanges(before, now)).toEqual([
      'citations -1',
      'links +1 -1',
      'ids +1 -1 (gone A.md#a, new B.md#b)',
    ])
  })
})
