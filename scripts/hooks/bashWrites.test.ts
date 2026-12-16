import { describe, expect, it } from 'vitest'

import { bashWrites } from './bashWrites.ts'

describe('bashWrites', () => {
  it.each([
    ['sed -i', "sed -i 's/a/b/' docs/GUIDE.md", ['docs/GUIDE.md']],
    ['sed -i among other flags', "sed -E -i 's/a/b/' docs/GUIDE.md", ['docs/GUIDE.md']],
    ['a redirect', 'echo hi > notes.md', ['notes.md']],
    ['an append to a quoted path', 'echo hi >> "docs/GUIDE.md"', ['docs/GUIDE.md']],
    ['a heredoc', "cat > src/tea.test.ts <<'EOF'\nbody\nEOF", ['src/tea.test.ts']],
    ['tee', 'echo hi | tee -a docs/GUIDE.md', ['docs/GUIDE.md']],
    [
      'an inline script, each once',
      "node - <<'EOF'\nfs.writeFileSync('a.cy.ts', fs.readFileSync('a.cy.ts') + more)\nEOF",
      ['a.cy.ts'],
    ],
    [
      'an inline script that appends',
      `node -e "await appendFile('tea.contract.ts', more)"`,
      ['tea.contract.ts'],
    ],
  ])('finds what is written by %s', (_, command, files) => {
    expect(bashWrites(command)).toEqual(files)
  })

  it('gives a Git Bash path as git reads it', () => {
    expect(bashWrites('echo hi > /c/work/docs/GUIDE.md')).toEqual(['c:/work/docs/GUIDE.md'])
  })

  it.each([
    ['a file only read', 'grep -n tea docs/GUIDE.md 2>/dev/null | head -3'],
    ['a spec only run', 'npx vitest run src/tea.test.ts 2>&1 | tail -3'],
    ['a doc printed into another kind of file', 'sed -n 1,5p docs/GUIDE.md > old.txt'],
    ['source', "sed -i 's/a/b/' src/tea.ts"],
    ['an extension that only starts like one', 'echo hi > tea.md5'],
    ['a path from the home folder', 'echo hi > ~/notes.md'],
    ['a path from a variable', 'echo hi > "$TEMP/notes.md"'],
  ])('leaves out %s', (_, command) => {
    expect(bashWrites(command)).toEqual([])
  })
})
