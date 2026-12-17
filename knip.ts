// npm run unused leaves specs and src/testing/ out, so what only they use is unused; a
// `/** @keep <why> */` keeps one, until it gains a caller. npm run unused:tests counts specs in.
import { readFileSync } from 'node:fs'

import type { KnipConfig } from 'knip'

const starters = [
  'package.json',
  'lefthook.yml',
  'eslint.config.js',
  '.claude/settings.json',
  '.claude/skills/retro/SKILL.md',
]
/** Each script a starter names, so one that nothing starts any more is reported as unused. */
const started = starters.flatMap(
  (file) => readFileSync(file, 'utf8').match(/\bscripts\/[\w/-]+\.ts\b/g) ?? [],
)

const config: KnipConfig = {
  entry: [
    // Built ahead of CHRONICLE_PLAN.md#history-scrubber (§3) and CHRONICLE_PLAN.md#history-diff (§D1).
    // Drop each once it's imported: knip won't say, and an entry's exports go unchecked.
    'src/domain/documentDiff.ts!',
    'src/editor/markFrames.ts!',
    'src/editor/replay.ts!',
    'src/stores/markSetsStore.ts!',
    ...new Set(started.map((file) => `${file}!`)),
    // Started by name, not path: the Node preload in .npmrc, and the VS Code extension.
    'scripts/vscode-env/vscodeEnv.ts!',
    'tools/citation-hover/extension.ts!',
  ],
  project: [
    'src/**/*.{ts,vue,css}!',
    '!src/testing/**!',
    '!src/**/*.contract.ts!',
    'scripts/**/*.ts!',
    'tools/**/*.ts!',
  ],
  tags: ['-keep'],
  ignoreDependencies: [
    // @tiptap/vue-3/menus imports it, but lists it only as an optional dependency
    '@tiptap/extension-bubble-menu',
    // The extension host supplies it; @types/vscode types it
    'vscode',
    // .npmrc preloads it into Node
    'vscode-env',
  ],
}

export default config
