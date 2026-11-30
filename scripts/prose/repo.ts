// Reads the repo and its files at git HEAD: the only part of the resolver that touches disk.
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'

import { isCode } from './found.ts'

/** Whether a file can hold a citation or be cited, so whether it's read. */
export const citable = (path: string) => extname(path) === '.md' || isCode(path)

/** The citable files committed at HEAD, as path → text, by HEAD's own list, so one gone since is too. */
export function readGitHead(): Map<string, string> {
  // From the root, as pre-commit runs this in its `.staged/` copy, which HEAD doesn't hold.
  const tree = spawnSync('git', ['ls-tree', '-r', '--full-tree', '--name-only', 'HEAD'], {
    encoding: 'utf8',
  })
  const wanted = tree.stdout.split('\n').filter((p) => p && citable(p))
  // One `git cat-file` for them all, as a `git show` each costs seconds across the repo's code.
  const listed = wanted.map((p) => `HEAD:${p}\n`).join('')
  const out = spawnSync('git', ['cat-file', '--batch'], {
    input: listed,
    maxBuffer: Infinity,
  }).stdout
  const gitHead = new Map<string, string>()
  let at = 0
  for (const path of wanted) {
    const headerEnd = out.indexOf('\n', at)
    // `<sha> blob <size>`, then the bytes and a newline; or `<name> missing`, with nothing after.
    const size = /^\S+ blob (\d+)$/.exec(out.toString('utf8', at, headerEnd))?.[1]
    at = headerEnd + 1
    if (size === undefined) continue
    gitHead.set(path, out.toString('utf8', at, at + Number(size)))
    at += Number(size) + 1
  }
  return gitHead
}

/** Every file in a repo under `root`, as its path from `root`, which a code span can name. */
export function listRepo(root = '.'): string[] {
  const at = (path: string) => join(root, path)
  if (existsSync(at('.git'))) {
    // Through git, so a locally excluded private file isn't read.
    const listed = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
      cwd: root,
      encoding: 'utf8',
    })
    return listed.stdout.split('\n').filter((p) => p && existsSync(at(p)))
  }
  // Pre-commit's `.staged/` copy has no `.git`, and holds only what's staged.
  const walk = (dir: string): string[] =>
    readdirSync(at(dir)).flatMap((name) => {
      const path = dir === '.' ? name : `${dir}/${name}`
      if (name === 'node_modules') return []
      return statSync(at(path)).isDirectory() ? walk(path) : [path]
    })
  return walk('.')
}

/** Every file a citation can be in or land on, under `root`, as path from `root` → text. */
export function readRepo(root = '.', paths = listRepo(root)): Map<string, string> {
  return new Map(paths.filter(citable).map((p) => [p, readFileSync(join(root, p), 'utf8')]))
}
