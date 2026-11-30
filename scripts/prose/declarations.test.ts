import { describe, expect, it } from 'vitest'

import { fileDeclarations } from './declarations.ts'

/** A declaration's file, and where its name sits there on one line, as the specs read it. */
const inFile = (path: string) => (line: number, column: number, length: number) => ({
  path,
  start: { line, column },
  end: { line, column: column + length },
})

describe('fileDeclarations', () => {
  it("names a module's own declarations, exported or not, but not a function's locals", () => {
    const code = [
      'export function build(input: string) {',
      '  const local = input',
      '  return local',
      '}',
      'const limit = 3',
      'export type Shape = string',
      'class Helper {}',
      'export enum Kind {}',
    ].join('\n')
    const at = inFile('src/a.ts')

    expect(fileDeclarations('src/a.ts', code)).toEqual([
      { name: 'build', kind: 'function', exported: true, ...at(1, 16, 5) },
      { name: 'limit', kind: 'variable', exported: false, ...at(5, 6, 5) },
      { name: 'Shape', kind: 'type', exported: true, ...at(6, 12, 5) },
      { name: 'Helper', kind: 'class', exported: false, ...at(7, 6, 6) },
      { name: 'Kind', kind: 'enum', exported: true, ...at(8, 12, 4) },
    ])
  })

  it('names the members of a class, an interface, a type literal and an enum, exported with it', () => {
    const code = [
      'export interface Store {',
      '  save(): void',
      '  rows: number',
      '  onSave: () => void',
      '}',
      'class Disk {',
      '  private read() {}',
      '}',
      'export type Point = { x: number }',
      'enum Mode { Draft }',
    ].join('\n')
    const at = inFile('src/b.ts')

    expect(fileDeclarations('src/b.ts', code)).toEqual([
      { name: 'Store', kind: 'interface', exported: true, ...at(1, 17, 5) },
      { name: 'save', kind: 'method', container: 'Store', exported: true, ...at(2, 2, 4) },
      { name: 'rows', kind: 'property', container: 'Store', exported: true, ...at(3, 2, 4) },
      { name: 'onSave', kind: 'method', container: 'Store', exported: true, ...at(4, 2, 6) },
      { name: 'Disk', kind: 'class', exported: false, ...at(6, 6, 4) },
      { name: 'read', kind: 'method', container: 'Disk', exported: false, ...at(7, 10, 4) },
      { name: 'Point', kind: 'type', exported: true, ...at(9, 12, 5) },
      { name: 'x', kind: 'property', container: 'Point', exported: true, ...at(9, 22, 1) },
      { name: 'Mode', kind: 'enum', exported: false, ...at(10, 5, 4) },
      { name: 'Draft', kind: 'enumMember', container: 'Mode', exported: false, ...at(10, 12, 5) },
    ])
  })

  it('names what a store or composable returns, where it is declared inside', () => {
    const store = [
      "export const useThingsStore = defineStore('things', () => {",
      '  const things = ref([])',
      '  function add() {}',
      '  return { things, add, count: 0 }',
      '})',
    ].join('\n')
    const composable = [
      'function useCounter() {',
      '  const value = ref(0)',
      '  return reactive({ value })',
      '}',
    ].join('\n')
    const inStore = inFile('src/thingsStore.ts')
    const inCounter = inFile('src/useCounter.ts')

    expect(fileDeclarations('src/thingsStore.ts', store)).toEqual([
      { name: 'useThingsStore', kind: 'variable', exported: true, ...inStore(1, 13, 14) },
      {
        name: 'things',
        kind: 'variable',
        container: 'useThingsStore',
        exported: true,
        ...inStore(2, 8, 6),
      },
      {
        name: 'add',
        kind: 'function',
        container: 'useThingsStore',
        exported: true,
        ...inStore(3, 11, 3),
      },
      {
        name: 'count',
        kind: 'property',
        container: 'useThingsStore',
        exported: true,
        ...inStore(4, 24, 5),
      },
    ])
    expect(fileDeclarations('src/useCounter.ts', composable)).toEqual([
      { name: 'useCounter', kind: 'function', exported: false, ...inCounter(1, 9, 10) },
      {
        name: 'value',
        kind: 'variable',
        container: 'useCounter',
        exported: false,
        ...inCounter(2, 8, 5),
      },
    ])
  })

  it("leaves alone what any other function returns, as a fixture's object", () => {
    const fixture = 'export function makeRow() {\n  const id = 1\n  return { id }\n}'
    const at = inFile('src/rows.ts')

    expect(fileDeclarations('src/rows.ts', fixture)).toEqual([
      { name: 'makeRow', kind: 'function', exported: true, ...at(1, 16, 7) },
    ])
  })

  it('counts a declaration exported by name later, as a default or in a list under another name', () => {
    const code = 'const router = 1\nconst rule = 2\nexport default router\nexport { rule as rules }'
    const at = inFile('src/c.ts')

    expect(fileDeclarations('src/c.ts', code)).toEqual([
      { name: 'router', kind: 'variable', exported: true, ...at(1, 6, 6) },
      { name: 'rule', kind: 'variable', exported: true, ...at(2, 6, 4) },
    ])
  })

  it("names a component script's declarations on their file lines, and nothing in its template", () => {
    const component = [
      '<script setup lang="ts">',
      'const groups = computed(() => [])',
      '</script>',
      '<template>',
      '  <p>{{ groups }}</p>',
      '</template>',
    ].join('\n')
    const at = inFile('src/Panel.vue')

    expect(fileDeclarations('src/Panel.vue', component)).toEqual([
      { name: 'groups', kind: 'variable', exported: false, ...at(2, 6, 6) },
    ])
  })

  it("reads no declarations from a file that isn't code", () => {
    expect(fileDeclarations('NOTES.md', '# Notes')).toBeUndefined()
    expect(fileDeclarations('src/a.css', '.a {}')).toBeUndefined()
  })
})
