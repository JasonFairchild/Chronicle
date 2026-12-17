import { describe, expect, it } from 'vitest'

import { isCompound, simpleCommands } from './simpleCommands.ts'

describe('simpleCommands', () => {
  it.each([
    ['&&', 'git log -3 && rm a.txt', ['git log -3', 'rm a.txt']],
    ['||', 'rm a.txt || ls', ['rm a.txt', 'ls']],
    ['a semicolon', 'rm a.txt; git log -3', ['rm a.txt', 'git log -3']],
    ['a pipe', 'git diff | git apply', ['git diff', 'git apply']],
    ['a line end', 'npm run test\nrm a.txt', ['npm run test', 'rm a.txt']],
    ['a loop', 'for f in a b; do rm "$f.txt"; done', ['for f in a b', 'rm $f.txt', 'done']],
    ['a condition', 'if ! git fetch; then time ls; fi', ['git fetch', 'ls', 'fi']],
    ['braces', '{ git fetch; ls; }', ['git fetch', 'ls']],
    ['a subshell', '(cd src && rm a.txt)', ['cd src', 'rm a.txt']],
    ['output sent to another stream', 'npm run test 2>&1; rm a.txt', ['npm run test', 'rm a.txt']],
    ['a heredoc', "cat > x.new <<'EOF'\nbody\nEOF\nrm x.new", ['cat', 'rm x.new']],
  ])('splits a command at %s', (_, command, commands) => {
    expect(simpleCommands(command).map((words) => words.join(' '))).toEqual(commands)
  })

  it.each([
    ['a variable set for a command', 'FORCE=1 rm a.txt', ['rm', 'a.txt']],
    ['a redirect', 'rm -f a.txt 2>&1 >/dev/null', ['rm', '-f', 'a.txt']],
    ['a redirect of both streams', 'rm &>log.txt a.txt', ['rm', 'a.txt']],
    ['a comment', 'ls # first; rm a.txt after', ['ls']],
    ['a heredoc body', "cat <<'EOF'\nrm a.txt\nEOF", ['cat']],
    ['a heredoc body opened against a word', "cat >e2e.js<<'EOF'\nrm a.txt\nEOF", ['cat']],
    ['a heredoc body with an escaped delimiter', 'cat <<\\EOF\nrm a.txt\nEOF', ['cat']],
  ])('leaves out %s', (_, command, words) => {
    expect(simpleCommands(command)).toEqual([words])
  })

  it.each([
    ['quoted', 'echo "cleared; rm a.txt" done', ['echo', 'cleared; rm a.txt', 'done']],
    ['in escaped quotes', 'echo "a \\"b; c\\" d"', ['echo', 'a "b; c" d']],
    ['in braces', 'git add {a,b}.ts', ['git', 'add', '{a,b}.ts']],
    ['escaped', 'find . -exec ls {} \\;', ['find', '.', '-exec', 'ls', '{}', ';']],
  ])('keeps an argument whole: %s', (_, command, words) => {
    expect(simpleCommands(command)).toEqual([words])
  })
})

describe('isCompound', () => {
  it.each([
    ['one after another', 'cat a.txt; git add tea.ts'],
    ['one inside another', 'git add $(git diff --name-only)'],
    ['one inside a quoted argument', 'echo "$(git branch tea)"'],
  ])('is true of two commands: %s', (_, command) => {
    expect(isCompound(command)).toBe(true)
  })

  it.each([
    ['on its own', 'git add tea.ts'],
    ['after a cd', 'cd ../kettle && git add tea.ts'],
  ])('is false of one command %s', (_, command) => {
    expect(isCompound(command)).toBe(false)
  })
})
