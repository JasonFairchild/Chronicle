// What a code span names among the repo's declarations and files.
import { basename, extname } from 'node:path'

import { type Declaration } from './declarations.ts'
import { foundIn } from './found.ts'

export function byNameOf(declared: Iterable<Declaration>) {
  const byName = new Map<string, Declaration[]>()
  for (const d of declared) {
    const same = byName.get(d.name)
    if (same) same.push(d)
    else byName.set(d.name, [d])
  }
  return byName
}

/** Every file's declarations by name, each read through the cache. */
export const declarationsByName = (files: Map<string, string>, names: string[]) =>
  byNameOf([...files].flatMap(([path, text]) => foundIn(path, text, names).declarations))

/** What a code span names: one declaration, or the several it could mean. */
export interface Naming {
  declaration?: Declaration
  ambiguous: Declaration[]
  /** Whether its prefix is a call site's variable rather than a container or file name. */
  prefixIsVariable: boolean
  /** Linked by whichever export has its name, past a call site's variable or as a plain word, so a new export can take it. */
  byExportAlone: boolean
}

/** Kinds `name()` can't mean. */
const uncallable = new Set<Declaration['kind']>([
  'property',
  'interface',
  'type',
  'enum',
  'enumMember',
])

export const stemOf = (path: string) => basename(path, extname(path))

const onlyOne = <T>(list: T[]) => (list.length === 1 ? list[0] : undefined)

/**
 * What a code span in file `from` names, as `name`, `name()` or `Prefix.name`: the only declaration
 * by that name, else the only one in `from`, as a comment's own scope reads it, else the only one
 * exported. A prefix is the declaration's container or its file's name; any other is a call site's
 * variable, as `drafts.addMark`, so the member alone is named, among exports.
 */
export function naming(
  text: string,
  from: string,
  byName: Map<string, Declaration[]>,
): Naming | undefined {
  const named = /^(?:([A-Za-z_$][\w$]*)\.)?([A-Za-z_$][\w$]*)(\(\))?$/.exec(text)
  if (!named) return undefined
  const [, prefix, name, call] = named
  const byIt = byName.get(name) ?? []
  const inPrefix = byIt.filter((d) => d.container === prefix || stemOf(d.path) === prefix)
  const prefixIsVariable = !!prefix && !inPrefix.length
  // A variable reaches another file's declaration only if it's exported, so `router.resolve()` isn't ours.
  const scope = prefixIsVariable ? byIt.filter((d) => d.exported) : prefix ? inPrefix : byIt
  const all = scope.filter((d) => !call || !uncallable.has(d.kind))
  const exported = all.filter((d) => d.exported)
  // A plain word is mostly a parameter or prose's own, as `doc` or `root`, so it needs a module's export.
  const plainWord = (!prefix || prefixIsVariable) && !call && /^[a-z]+$/.test(name)
  const declaration = plainWord
    ? onlyOne(exported.filter((d) => !d.container))
    : (onlyOne(all) ?? onlyOne(all.filter((d) => d.path === from)) ?? onlyOne(exported))
  const ambiguous = declaration || plainWord ? [] : all
  return { declaration, ambiguous, prefixIsVariable, byExportAlone: prefixIsVariable || plainWord }
}

/**
 * The one path a code span names: itself, or the only one ending in it. Its extension is always
 * written, a component's too, so a file reads apart from a bare name, which is a declaration's.
 */
export function linkedPath(name: string, paths: Set<string>): string | undefined {
  if (paths.has(name)) return name
  const ends = [...paths].filter((p) => p.endsWith(`/${name}`))
  return ends.length === 1 ? ends[0] : undefined
}
