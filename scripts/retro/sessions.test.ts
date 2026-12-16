import { describe, expect, it } from 'vitest'

import { readSession } from './sessions.ts'

const AT = '2026-12-01T10:00:00.000Z'

/** A transcript as the harness writes it, one JSON row per line. */
const read = (...rows: (object | string)[]) =>
  readSession(
    'session-1',
    rows.map((r) => (typeof r === 'string' ? r : JSON.stringify(r))).join('\n'),
    /[\\/]memory[\\/]/,
  )

/** A user row, its content a string as typed, or parts, as tool results come. */
const userRow = (content: unknown, extra: Record<string, unknown> = {}): object => ({
  type: 'user',
  timestamp: AT,
  message: { role: 'user', content },
  ...extra,
})

const assistantRow = (blocks: object[], extra: Record<string, unknown> = {}): object => ({
  type: 'assistant',
  timestamp: AT,
  message: { role: 'assistant', content: blocks },
  ...extra,
})

const text = (words: string): object => ({ type: 'text', text: words })

const toolUse = (name: string, input: Record<string, unknown> = {}): object => ({
  type: 'tool_use',
  name,
  input,
})

const toolResult = (content: unknown): object => ({ type: 'tool_result', content })

describe('readSession', () => {
  it('pairs each prompt with the reply it answers, from that reply’s last tool call on', () => {
    const session = read(
      { type: 'ai-title', aiTitle: 'Tune the lamp' },
      userRow('Make the lamp brighter', { timestamp: '2026-12-01T09:00:00.000Z' }),
      assistantRow([text('Looking at the lamp first.'), toolUse('Read', { file_path: 'lamp.ts' })]),
      assistantRow([text('The lamp now reads 80 lumens.')]),
      userRow('And the shade?', { timestamp: '2026-12-01T09:05:00.000Z' }),
    )

    expect(session.title).toBe('Tune the lamp')
    expect(
      session.turns.map(({ n, at, kind, text, before }) => ({ n, at, kind, text, before })),
    ).toEqual([
      {
        n: 1,
        at: '2026-12-01T09:00:00.000Z',
        kind: 'prompt',
        text: 'Make the lamp brighter',
        before: '',
      },
      {
        n: 2,
        at: '2026-12-01T09:05:00.000Z',
        kind: 'prompt',
        text: 'And the shade?',
        before: 'The lamp now reads 80 lumens.',
      },
    ])
    expect(session.replies.map((r) => r.text)).toEqual([
      'Looking at the lamp first.',
      'The lamp now reads 80 lumens.',
    ])
  })

  it('keeps a message typed while a reply ran, and not one queued by an agent or a task', () => {
    const queued = (origin: string, prompt: unknown): object => ({
      type: 'attachment',
      timestamp: AT,
      attachment: {
        type: 'queued_command',
        commandMode: 'prompt',
        origin: { kind: origin },
        prompt,
      },
    })
    const session = read(
      userRow('Hang the coat'),
      assistantRow([text('Finding a hook.'), toolUse('Read')]),
      queued('human', [text('<ide_opened_file>coat.ts</ide_opened_file>'), text('and the hat')]),
      queued('peer', '<agent-message from="a1">Hung.</agent-message>'),
      queued('task-notification', '<task-notification>Done.</task-notification>'),
      assistantRow([text('Both are up.')]),
      userRow('thanks for the coat'),
    )

    expect(session.turns.map((t) => [t.text, t.before])).toEqual([
      ['Hang the coat', ''],
      ['and the hat', ''],
      ['thanks for the coat', 'Both are up.'],
    ])
  })

  it('drops the size tables that close a reply, and keeps any other table', () => {
    const turnTable = '| Turn 2 | files |\n| --- | --- |\n| this turn | 1 |\n'
    const session = read(
      assistantRow([text(`The kettle boils.\n\n${turnTable}`)]),
      userRow('Pour it'),
      assistantRow([
        text(`Poured.\n\n| file | turn |\n| --- | --: |\n| cup.ts | +1 −0 |\n\n${turnTable}`),
      ]),
      userRow('Now steep'),
      assistantRow([text('Teas:\n\n| file | steep |\n| --- | --- |\n| green.ts | 2 min |')]),
      userRow('Green then'),
    )

    expect(session.turns.map((t) => t.before)).toEqual([
      'The kettle boils.',
      'Poured.',
      'Teas:\n\n| file | steep |\n| --- | --- |\n| green.ts | 2 min |',
    ])
  })

  it('adds the last long reply beside a reply under 300 characters, which the user can’t be answering', () => {
    const first = `Q1. ${'w'.repeat(296)}`
    const second = `Q2. ${'v'.repeat(296)}`
    const session = read(
      assistantRow([text(first)]),
      userRow('q1 yes'),
      assistantRow([
        text(`Done.\n\n| Turn 2 | files |\n| --- | --- |\n| ${'1'.repeat(300)} | 1 |`),
      ]),
      userRow('go on'),
      assistantRow([text(second)]),
      userRow('q2 no'),
      assistantRow([text(second.slice(0, 299))]),
      userRow('fine'),
    )

    expect(session.turns.map((t) => t.earlier)).toEqual([undefined, first, undefined, second])
  })

  it('keeps the reply a Stop hook sent back, beside the short one that followed', () => {
    const whole = `Q1. ${'w'.repeat(296)}`
    const session = read(
      assistantRow([text(whole)]),
      userRow('Stop hook feedback:\nThese comments run long.', { isMeta: true }),
      assistantRow([text('They stand.')]),
      userRow('q1 yes'),
    )

    expect(session.turns.map((t) => [t.before, t.earlier])).toEqual([['They stand.', whole]])
  })

  it.each([
    [
      'a slash command with arguments',
      '<command-name>/cr</command-name><command-args>quick</command-args>',
      '/cr quick',
    ],
    [
      'a paste, marked apart from what was typed around it',
      'see <pasted_content id="p1">\n line one\n</pasted_content id="p1"> please',
      'see [pasted:]\nline one\n[end of paste] please',
    ],
    [
      'a selection, as the lines it names',
      '<ide_selection>The user selected the lines 4 to 9 from c:\\repo\\a.ts:\nconst a = 1</ide_selection>',
      '[selected lines 4-9 of c:\\repo\\a.ts]',
    ],
  ])('keeps %s', (_, part, kept) => {
    const session = read(userRow([text(part), text('the toaster')]))

    expect(session.turns.map((t) => t.text)).toEqual([`${kept}\n\nthe toaster`])
  })

  it.each([
    [
      'a selection alone',
      '<ide_selection>The user selected the lines 1 to 2 from b.ts:\nx</ide_selection>',
    ],
    ['a system reminder', '<system-reminder>Files changed.</system-reminder>'],
    ['a local command’s output', '<local-command-stdout>Compacted</local-command-stdout>'],
    [
      'a caveat',
      'Caveat: The messages below were generated by the user while running local commands.',
    ],
    [
      'a continued session’s summary',
      'This session is being continued from a previous conversation.',
    ],
  ])('makes no turn of %s', (_, part) => {
    const session = read(userRow([text(part)]), userRow('the blender'))

    expect(session.turns.map((t) => t.text)).toEqual(['the blender'])
  })

  it('counts bare slash commands, model switches and task notifications rather than keeping them', () => {
    const session = read(
      userRow('<command-name>/compact</command-name><command-args></command-args>'),
      userRow('<command-name>/clear</command-name>'),
      userRow('<command-name>/model</command-name><command-args>opus</command-args>'),
      userRow('<task-notification><task-id>t1</task-id></task-notification>'),
      userRow('the mixer'),
    )

    expect(session.turns.map((t) => t.text)).toEqual(['the mixer'])
    expect(session.skipped).toEqual({ commands: 3, notifications: 1, blocked: 0 })
  })

  it('marks the prompt after an interruption or a compaction, and only that one', () => {
    const session = read(
      userRow('start the oven'),
      userRow([text('[Request interrupted by user]')]),
      userRow('no, the grill'),
      { type: 'system', subtype: 'compact_boundary', compactMetadata: { trigger: 'auto' } },
      userRow('the grill’s summary', { isCompactSummary: true }),
      userRow('thanks'),
      userRow('more coal'),
    )

    expect(session.turns.map((t) => [t.text, t.interrupted, t.compacted])).toEqual([
      ['start the oven', false, undefined],
      ['no, the grill', true, undefined],
      ['thanks', false, 'auto'],
      ['more coal', false, undefined],
    ])
  })

  it('keeps a rejection’s reason beside the plan or command it rejected and the text written before it, and the answers to questions', () => {
    const refused =
      "The user doesn't want to proceed with this tool use. The tool use was rejected. The user provided the following reason for the rejection: "
    const session = read(
      assistantRow([text('Reading first.'), toolUse('Read'), text('Short answers first.')]),
      assistantRow([toolUse('ExitPlanMode', { plan: 'Paint the shed' })]),
      userRow([toolResult(`${refused} the fence first`)]),
      assistantRow([toolUse('Bash', { command: 'rm fridge' })]),
      userRow([toolResult([text(`${refused} keep the fridge`)])]),
      assistantRow([text('One choice left.'), toolUse('AskUserQuestion')]),
      userRow([toolResult('The user answered: "Colour?"="Blue"')]),
      assistantRow([toolUse('AskUserQuestion')]),
      userRow([toolResult([text('Your questions have been answered: "Size?"="Small"')])]),
    )

    expect(session.turns.map((t) => [t.kind, t.text, t.before, t.rejected])).toEqual([
      ['rejection', 'the fence first', 'Short answers first.', 'ExitPlanMode: Paint the shed'],
      ['rejection', 'keep the fridge', '', 'Bash: rm fridge'],
      ['answer', 'The user answered: "Colour?"="Blue"', 'One choice left.', undefined],
      ['answer', 'Your questions have been answered: "Size?"="Small"', '', undefined],
    ])
  })

  it('takes the harness’s words only where a result opens with them, not from a tool’s output', () => {
    const session = read(
      userRow([
        toolResult(
          "The user doesn't want to proceed with this tool use. The tool use was rejected.",
        ),
      ]),
      userRow([
        toolResult(
          "log: The user doesn't want to proceed with this tool use. The user provided the following reason for the rejection: quoted",
        ),
      ]),
      userRow([toolResult('grep hit: The user answered: "Mug?"="Yes"')]),
      userRow([toolResult('note: Permission to use Bash has been denied')]),
      userRow([toolResult('The user answered: "Lid?"="No"')]),
      userRow([toolResult('Permission for this action was denied.')]),
    )

    expect(session.turns.map((t) => t.text)).toEqual(['The user answered: "Lid?"="No"'])
    expect(session.skipped.blocked).toBe(1)
  })

  it('counts blocked tool calls', () => {
    const session = read(
      userRow([
        toolResult(
          'Permission to use Bash with command cd shed\ngit reset --hard has been denied.',
        ),
      ]),
      userRow([toolResult([text('Permission for this action was denied.')])]),
    )

    expect(session.turns).toEqual([])
    expect(session.skipped.blocked).toBe(2)
  })

  it('reads only the main thread’s user words, past lines that aren’t JSON', () => {
    const session = read(
      'not json',
      userRow('a subagent’s brief', { isSidechain: true }),
      userRow('a skill’s body', { isMeta: true }),
      userRow('the summary', { isCompactSummary: true }),
      assistantRow([text('a subagent’s reply')], { isSidechain: true }),
      userRow('the sink'),
    )

    expect(session.turns.map((t) => [t.text, t.before])).toEqual([['the sink', '']])
  })

  it('counts skills loaded and puts files edited under the prompt they followed', () => {
    const session = read(
      userRow('tidy the drawer'),
      assistantRow([
        toolUse('Skill', { skill: 'write-docs' }),
        toolUse('Read', { file_path: 'c:/repo/spoon.ts' }),
        toolUse('Edit', { file_path: 'c:/repo/fork.ts' }),
        toolUse('Write', { file_path: 'c:/repo/knife.ts' }),
      ]),
      userRow('and the shelf'),
      assistantRow([
        toolUse('Skill', { skill: 'write-docs' }),
        toolUse('Edit', { file_path: 'c:/repo/plate.ts' }),
      ]),
    )

    expect(Object.fromEntries(session.skills)).toEqual({ 'write-docs': 2 })
    expect(session.turns.map((t) => [...t.edited])).toEqual([
      ['c:/repo/fork.ts', 'c:/repo/knife.ts'],
      ['c:/repo/plate.ts'],
    ])
  })

  it('keeps writes to watched files, by file tool or shell, and not reads or other files', () => {
    const session = read(
      assistantRow(
        [
          toolUse('Write', { file_path: 'c:/home/memory/tea.md', content: 'green' }),
          toolUse('Edit', {
            file_path: 'c:\\home\\memory\\tea.md',
            old_string: 'green',
            new_string: 'black',
          }),
          toolUse('Edit', { file_path: 'c:/repo/coffee.md', old_string: 'a', new_string: 'b' }),
          toolUse('Read', { file_path: 'c:/home/memory/tea.md' }),
          toolUse('Bash', { command: 'mv c:/home/memory/tea.md c:/home/memory/old-tea.md' }),
          toolUse('Bash', { command: 'echo sencha > c:/home/memory/tea.md' }),
          toolUse('Bash', { command: 'cat c:/home/memory/tea.md 2>/dev/null' }),
          toolUse('Bash', {
            command: `node -e "[1].map((x) => x); require('fs').statSync('c:/home/memory/tea.md')"`,
          }),
          toolUse('Bash', { command: 'ls c:/home/memory/ && grep -c tea c:/home/memory/tea.md' }),
          toolUse('Bash', {
            command: `node -e "fs.writeFileSync('c:/home/memory/tea.md', 'chai')"`,
          }),
        ],
        { timestamp: '2026-12-02T08:00:00.000Z' },
      ),
    )

    expect(session.changes).toEqual([
      {
        at: '2026-12-02T08:00:00.000Z',
        file: 'c:/home/memory/tea.md',
        tool: 'Write',
        text: 'green',
      },
      {
        at: '2026-12-02T08:00:00.000Z',
        file: 'c:\\home\\memory\\tea.md',
        tool: 'Edit',
        text: '- green\n+ black',
      },
      {
        at: '2026-12-02T08:00:00.000Z',
        file: '(shell)',
        tool: 'Bash',
        text: 'mv c:/home/memory/tea.md c:/home/memory/old-tea.md',
      },
      {
        at: '2026-12-02T08:00:00.000Z',
        file: '(shell)',
        tool: 'Bash',
        text: 'echo sencha > c:/home/memory/tea.md',
      },
      {
        at: '2026-12-02T08:00:00.000Z',
        file: '(shell)',
        tool: 'Bash',
        text: `node -e "fs.writeFileSync('c:/home/memory/tea.md', 'chai')"`,
      },
    ])
  })
})
