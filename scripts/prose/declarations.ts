// Finds the names a code span can cite in a source file, through TypeScript's parser, so a
// backticked name in a doc or comment links to where it's declared. A function's locals are left
// out: a doc names what a module offers, and every `entry` in a loop would make the name ambiguous.
import { extname } from 'node:path'

import ts from 'typescript'

import { type Place, scriptKinds, type Span, vueScript } from './comments.ts'

type DeclarationKind =
  | 'function'
  | 'class'
  | 'interface'
  | 'type'
  | 'enum'
  | 'variable'
  | 'method'
  | 'property'
  | 'enumMember'

/** A name a code span can cite, and where that name sits in its file. */
export interface Declaration extends Span {
  /** Its file's path from the repo's root. */
  path: string
  name: string
  kind: DeclarationKind
  /** The class, interface, type, enum, store or composable it's a member of. */
  container?: string
  /** Reachable from another file: exported itself, or a member of what is. */
  exported: boolean
}

/** The names a module exports from statements of their own: `export default x`, `export { x }`. */
function exportedByName(source: ts.SourceFile): Set<string> {
  const names = new Set<string>()
  for (const s of source.statements) {
    if (ts.isExportAssignment(s) && ts.isIdentifier(s.expression)) names.add(s.expression.text)
    if (ts.isExportDeclaration(s) && !s.moduleSpecifier && s.exportClause)
      if (ts.isNamedExports(s.exportClause))
        for (const e of s.exportClause.elements) names.add((e.propertyName ?? e.name).getText())
  }
  return names
}

/** What a name declares, read off the node it names; a const holding a function is one. */
function kindOf(declared: ts.Node): DeclarationKind {
  if (ts.isFunctionDeclaration(declared)) return 'function'
  if (ts.isClassDeclaration(declared)) return 'class'
  if (ts.isInterfaceDeclaration(declared)) return 'interface'
  if (ts.isTypeAliasDeclaration(declared)) return 'type'
  if (ts.isEnumDeclaration(declared)) return 'enum'
  if (ts.isEnumMember(declared)) return 'enumMember'
  if (ts.isMethodDeclaration(declared) || ts.isMethodSignature(declared)) return 'method'
  if (ts.isPropertySignature(declared) && declared.type && ts.isFunctionTypeNode(declared.type))
    return 'method'
  if (ts.isVariableDeclaration(declared)) {
    const init = declared.initializer
    const fn = init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
    return fn ? 'function' : 'variable'
  }
  return 'property'
}

const exportModifier = (node: ts.Node) =>
  (ts.getCombinedModifierFlags(node as ts.Declaration) & ts.ModifierFlags.Export) !== 0

/** A class's, interface's, type literal's or enum's members. */
function membersOf(s: ts.Statement): readonly ts.NamedDeclaration[] {
  if (ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isEnumDeclaration(s))
    return s.members
  if (ts.isTypeAliasDeclaration(s) && ts.isTypeLiteralNode(s.type)) return s.type.members
  return []
}

/** The body of a store or composable, a function itself or one its initializer passes, as to `defineStore`. */
function setupBody(node: ts.Node): ts.Block | undefined {
  if (ts.isFunctionDeclaration(node)) return node.body
  if (!ts.isVariableDeclaration(node) || !node.initializer) return undefined
  const init = node.initializer
  const fns = ts.isCallExpression(init) ? init.arguments : [init]
  const fn = fns.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a)) as
    ts.ArrowFunction | ts.FunctionExpression | undefined
  return fn && ts.isBlock(fn.body) ? fn.body : undefined
}

/** What a store's or composable's body returns: an object, or one passed to a call, as `reactive({ … })`. */
function returnedNames(body: ts.Block): ts.Identifier[] {
  const returned = body.statements.findLast(ts.isReturnStatement)?.expression
  const object = returned && ts.isCallExpression(returned) ? returned.arguments[0] : returned
  if (!object || !ts.isObjectLiteralExpression(object)) return []
  return object.properties.flatMap((p) => (p.name && ts.isIdentifier(p.name) ? [p.name] : []))
}

/** Where a returned name is declared in its body, else the name in the returned object. */
function declaredIn(body: ts.Block, returned: ts.Identifier): ts.Identifier {
  for (const s of body.statements) {
    const declared = ts.isVariableStatement(s) ? s.declarationList.declarations : [s]
    for (const d of declared)
      if (ts.isFunctionDeclaration(d) || ts.isVariableDeclaration(d))
        if (d.name && ts.isIdentifier(d.name) && d.name.text === returned.text) return d.name
  }
  return returned
}

/** Every name a code span can cite in a source file, in order, or undefined for a file that isn't code. */
export function fileDeclarations(path: string, text: string): Declaration[] | undefined {
  const scriptKind = scriptKinds[extname(path)]
  if (scriptKind === undefined) return undefined
  const code = path.endsWith('.vue') ? vueScript(text) : text
  const source = ts.createSourceFile(path, code, ts.ScriptTarget.Latest, true, scriptKind)
  const placeOf = (at: number): Place => {
    const { line, character } = source.getLineAndCharacterOfPosition(at)
    return { line: line + 1, column: character }
  }
  const named = exportedByName(source)
  const found: Declaration[] = []
  const add = (name: ts.Node, exported: boolean, container?: string) => {
    if (!ts.isIdentifier(name)) return
    const span = { start: placeOf(name.getStart(source)), end: placeOf(name.getEnd()) }
    const kind = kindOf(name.parent)
    found.push({ path, name: name.text, kind, ...(container && { container }), exported, ...span })
  }
  for (const s of source.statements) {
    const declared = ts.isVariableStatement(s) ? s.declarationList.declarations : [s]
    for (const d of declared as readonly ts.NamedDeclaration[]) {
      if (!d.name || !ts.isIdentifier(d.name)) continue
      const own = d.name.text
      const exported = exportModifier(d) || named.has(own)
      add(d.name, exported)
      for (const m of membersOf(s)) if (m.name) add(m.name, exported, own)
      const body = /^use[A-Z]/.test(own) ? setupBody(d) : undefined
      if (body) for (const r of returnedNames(body)) add(declaredIn(body, r), exported, own)
    }
  }
  return found
}
