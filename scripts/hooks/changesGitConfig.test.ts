import { describe, expect, it } from 'vitest'

import { changesGitConfig } from './changesGitConfig.ts'

describe('changesGitConfig', () => {
  it.each([
    ['a value set by name', 'git config core.hooksPath ./hooks'],
    ['a value set for every repo', 'git config --global user.name tea'],
    ['a value that reads like an option', 'git config core.pager --list'],
    ['a scope given after the key', 'git config a.b --global'],
    ['the set subcommand', 'git config set core.pager cat'],
    ['an unset, which names only its key', 'git config --unset core.pager'],
    ['the edit subcommand', 'git config edit'],
    ['the edit option', 'git config --global -e'],
    ['one after other work', 'npm run test 2>&1; git config core.pager cat'],
  ])('is true of %s', (_, command) => {
    expect(changesGitConfig(command)).toBe(true)
  })

  it.each([
    ['one key read', 'cat a.txt; git config core.autocrlf; ls'],
    ['one key of one scope', 'git config --global a.b; git config --system a.b'],
    ['one key of one repo', 'git config --local a.b; git config --worktree a.b'],
    ['where one key is set', 'git config --show-origin a.b; git config --show-scope a.b'],
    ['--get', 'git config --get core.hooksPath | cat'],
    ['--get-regexp', "ls; git config --get-regexp 'diff|autocrlf'"],
    ['--list', 'git config --list | grep -i diff; git config -l'],
    ['the get subcommand', 'git config get core.pager && ls'],
    ['the list subcommand', 'git config list --name-only | head -3'],
    ['a change named in a quoted argument', 'echo "then git config core.pager cat"'],
    ['another git command', 'git log config.ts other.ts'],
    ["another program's config", 'npm config set fund false'],
  ])('is false of %s', (_, command) => {
    expect(changesGitConfig(command)).toBe(false)
  })
})
