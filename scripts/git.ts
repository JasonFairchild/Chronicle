import { execFileSync } from 'node:child_process'
import { copyFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

function run(args: string[], env: NodeJS.ProcessEnv = {}): string {
  return execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: Infinity,
    stdio: 'pipe',
    env: { ...process.env, ...env },
  })
}

/** What a git command prints; throws where git fails, so a failure can't read as no output. */
export const git = (...args: string[]) => run(args)

/** Writes the working tree, untracked files included, as a git tree, and returns its hash. */
export function workingTree(): string {
  const index = join(tmpdir(), `chronicle-${process.pid}.index`) // its own, so staging is untouched
  const env = { GIT_INDEX_FILE: index }
  const realIndex = git('rev-parse', '--git-path', 'index').trim()
  copyFileSync(realIndex, index) // holds git's stat cache, so only changed files are hashed
  try {
    run(['add', '--all', ':/'], env)
    return run(['write-tree'], env).trim()
  } finally {
    rmSync(index, { force: true })
  }
}
