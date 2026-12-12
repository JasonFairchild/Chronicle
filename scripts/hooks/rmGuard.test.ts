import { describe, expect, it } from 'vitest'

import { rmGuard } from './rmGuard.ts'

const project = 'C:\\work\\chronicle'
const elsewhere = 'D:\\other'

describe('rmGuard', () => {
  it.each([
    ['a temp folder by variable', 'rm -f "$TEMP/probe.cjs"'],
    ['a temp folder by braced variable', 'rm ${TMP}/log.txt'],
    ['the scratchpad by path', 'rm "C:/Users/me/AppData/Local/Temp/claude/a1/scratchpad/log.txt"'],
    ['the scratchpad by Git Bash path', 'rm -f /c/Users/me/AppData/Local/Temp/claude/a1/x.bak'],
    [
      'the scratchpad by quoted Windows path',
      'rm "C:\\Users\\me\\AppData\\Local\\Temp\\claude\\a.txt"',
    ],
    ['/tmp', 'rm /tmp/probe.txt'],
    ['a temp file among others, in a compound command', 'git status; rm notes.txt "$TEMP/a"'],
  ])('refuses removing from %s, which cleans itself', (_, command) => {
    expect(rmGuard(command, project, project)).toBe('temp')
  })

  it.each([
    ['relative to the project', 'rm -f docs/spikes/citations/e2e-diag.log', project],
    ['by Git Bash path', 'rm -f /c/work/chronicle/docs/spikes/e2e.log', project],
    [
      'relative to a folder inside it',
      'rm -r .userdata',
      'C:\\work\\chronicle\\docs\\spikes\\hover',
    ],
    ['by glob', 'rm docs/spikes/*.log', project],
    ['past --', 'rm -f -- -odd.log', 'C:\\work\\chronicle\\docs\\spikes\\hover'],
  ])('refuses removing from docs/spikes/ %s, which the user clears', (_, command, cwd) => {
    expect(rmGuard(command, cwd, project)).toBe('spikes')
  })

  it.each([
    ['in the project', 'rm notes.txt', project],
    ['in the project by Git Bash path', 'rm -r /c/work/chronicle/src/old', 'C:\\Users\\me'],
    ['leaving docs/spikes/ by ..', 'rm docs/spikes/../../src/main.ts', project],
    ['in the project, in a compound command', 'git log -3 && rm notes.txt', project],
    [
      'in a memory folder',
      'rm "C:/Users/me/.claude/projects/c--work-chronicle/memory/old.md"',
      elsewhere,
    ],
    [
      'in a memory folder by Git Bash path',
      'rm /c/Users/me/.claude/projects/x/memory/a.md',
      elsewhere,
    ],
  ])('refuses removing a target %s, which moving to the trash keeps', (_, command, cwd) => {
    expect(rmGuard(command, cwd, project)).toBe('trash')
  })

  it.each([
    ['after &&', 'git log -3 && rm notes.txt'],
    ['before ;', 'rm notes.txt; git log -3'],
    ['on its own line', 'npm run test\nrm notes.txt'],
    ['in a loop', 'for f in a b; do rm "$f.txt"; done'],
    ['after an assignment', 'FORCE=1 rm notes.txt || ls'],
    ['in a subshell', '(cd src && rm notes.txt)'],
    ['after a heredoc', "cat > x.new <<'EOF'\nbody\nEOF\nrm x.new"],
  ])('refuses rm %s in a compound command', (_, command) => {
    expect(rmGuard(command, elsewhere, project)).toBe('compound')
  })

  it.each([
    ['rm on its own', 'rm notes.txt'],
    ['rm in a sibling of the project sharing its name', 'rm C:/work/chronicle-old/a.txt'],
    [
      'rm in a project folder of .claude other than memory',
      'rm C:/Users/me/.claude/projects/x/notes/a.md',
    ],
    ['rm with its output redirected', 'rm -f notes.txt 2>&1 >/dev/null'],
    ['rm in a quoted argument', 'echo "log cleared; rm no longer needed" && ls'],
    ['rm in a heredoc body', "cat > e2e.js <<'EOF'\nrm -f notes.txt\nEOF\nnode e2e.js"],
    [
      'rm in a heredoc opened against a word',
      "cat >e2e.js<<'EOF'\nrm -f notes.txt\nEOF\nnode e2e.js",
    ],
    ['rm in a heredoc with an escaped delimiter', 'cat <<\\EOF\nrm -f notes.txt\nEOF\nls'],
    ['rm in a comment', 'ls # first; rm notes.txt after\ngit status'],
    ['git rm, which a deny rule covers', 'git rm notes.txt && ls'],
    ['a command named like rm', 'rmdir old && ls'],
  ])('leaves %s to the permission rules', (_, command) => {
    expect(rmGuard(command, elsewhere, project)).toBeUndefined()
  })
})
