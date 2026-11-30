import { describe, expect, it } from 'vitest'

import { fileDeclarations } from './declarations.ts'
import { byNameOf, linkedPath, naming } from './naming.ts'

/** What a code span written in `from` names among `files`' declarations, as the resolver indexes them. */
const namedIn =
  (files: Record<string, string>) =>
  (span: string, from = 'NOTES.md') =>
    naming(
      span,
      from,
      byNameOf(Object.entries(files).flatMap(([path, text]) => fileDeclarations(path, text) ?? [])),
    )

describe('naming', () => {
  it('names one declaration as `name`, `name()` or `Container.name`, and nothing for a name with two or none', () => {
    const named = namedIn({
      'src/store.ts': 'export interface Store {\n  save(): void\n}\nexport function build() {}',
      'src/disk.ts': 'class Disk {\n  save() {}\n}\nexport { Disk }',
    })

    expect(named('build()')?.declaration).toMatchObject({ path: 'src/store.ts', name: 'build' })
    expect(named('build')?.declaration).toMatchObject({ path: 'src/store.ts', name: 'build' })
    expect(named('Store.save')?.declaration).toMatchObject({ name: 'save', container: 'Store' })
    expect(named('save')?.declaration).toBeUndefined()
    expect(named('missing')?.declaration).toBeUndefined()
  })

  it('names a name declared twice by the one exported, and nothing when both are or neither is', () => {
    const named = namedIn({
      'src/a.ts': 'export const maxRows = 1\nconst pageSize = 1\nexport const rowCount = 1',
      'src/b.ts': 'const maxRows = 2\nconst pageSize = 2\nexport const rowCount = 2',
    })

    expect(named('maxRows')?.declaration).toMatchObject({ path: 'src/a.ts' })
    expect(named('pageSize')?.declaration).toBeUndefined()
    expect(named('rowCount')?.declaration).toBeUndefined()
  })

  it("names by a plain word only a module's own export, as any could take it, and anything else by its call or container", () => {
    const named = namedIn({
      'src/a.ts':
        'function walk() {}\nexport interface Row {\n  draft: string\n}\nconst readRow = 1',
    })

    expect(named('walk')).toMatchObject({ declaration: undefined, byExportAlone: true })
    expect(named('walk()')).toMatchObject({ declaration: { name: 'walk' }, byExportAlone: false })
    expect(named('draft')?.declaration).toBeUndefined()
    expect(named('Row.draft')?.declaration).toMatchObject({ name: 'draft', container: 'Row' })
    expect(named('readRow')?.declaration).toMatchObject({ name: 'readRow' })
  })

  it("names an ambiguous name by the citing file's own declaration, and from elsewhere lists all it could mean", () => {
    const named = namedIn({
      'src/session.ts':
        'export function useSession() {\n  function save() {}\n  return { save }\n}',
      'src/repo.ts': 'export interface Repo {\n  save(): void\n}',
    })

    expect(named('save()', 'src/session.ts')?.declaration).toMatchObject({
      container: 'useSession',
    })
    expect(named('Repo.save()', 'src/session.ts')?.declaration).toMatchObject({
      container: 'Repo',
    })
    const fromDoc = named('save()')
    expect(fromDoc?.declaration).toBeUndefined()
    expect(fromDoc?.ambiguous.map((d) => d.container)).toEqual(['useSession', 'Repo'])
  })

  it("names a call site's member only among exports, as any could take it, and a member by its file's name", () => {
    const named = namedIn({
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

    expect(named('drafts.addMark')).toMatchObject({
      declaration: { name: 'addMark', container: 'useDraftsStore' },
      prefixIsVariable: true,
      byExportAlone: true,
    })
    expect(named('router.push')?.declaration).toBeUndefined()
    expect(named('router.resolve()')?.declaration).toBeUndefined()
    expect(named('draftsStore.flush()')).toMatchObject({
      declaration: { name: 'flush', path: 'src/stores/draftsStore.ts' },
      prefixIsVariable: false,
      byExportAlone: false,
    })
  })

  it("names nothing by a container's field written as a call, not a function of its name elsewhere", () => {
    const named = namedIn({
      'src/row.ts': 'export interface Row {\n  label: string\n}',
      'src/format.ts': 'export function label() {}',
    })

    expect(named('Row.label()')?.declaration).toBeUndefined()
  })
})

describe('linkedPath', () => {
  const paths = new Set([
    'src/a/one.ts',
    'src/b/two.ts',
    'src/c/Panel.vue',
    'src/a/index.ts',
    'src/b/index.ts',
  ])

  it.each([
    ['a repo path', 'src/a/one.ts', 'src/a/one.ts'],
    ['the end of only one path', 'two.ts', 'src/b/two.ts'],
    ["a component's name with its extension", 'Panel.vue', 'src/c/Panel.vue'],
  ])('links %s', (_, name, path) => {
    expect(linkedPath(name, paths)).toBe(path)
  })

  it.each([
    ['the end of several paths', 'index.ts'],
    ['a name without its extension', 'Panel'],
    ['a command', 'npm run x'],
    ['a citation', 'GUIDE.md#x'],
  ])('links nothing for %s', (_, name) => {
    expect(linkedPath(name, paths)).toBeUndefined()
  })
})
