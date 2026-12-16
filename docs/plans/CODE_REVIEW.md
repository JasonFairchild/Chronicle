# Code review

Status: paused; CHRONICLE_PLAN.md says when it resumes. Next here, the pass over test data across the specs, then A1 (started).

## Context

CHRONICLE_PLAN.md priority 1: understand and own the existing code, refactoring and simplifying as chances turn up. Where a planned priority changes a unit's code, land it first and review the code in its new shape. This file is deleted when the review is done, once anything that outlasts it has moved into the docs.

## Decisions

- **Outside in: screens, then composables, stores, model, repositories.** A caller shows what the code beneath it has to offer. A simplification found at a screen narrows an inner API before that API is reviewed, so the inner layer gets reviewed in its slimmed form. Rejected: following NewEntryView all the way down to Dexie first. That reaches the deepest layers before most of their callers have been read, so inner refactors get redone as other callers turn up.
- **Two tracks.** Track A is the entry and draft path through every layer; Track B is the editor. Track A comes first because it holds NewEntryView, the path every entry takes. Rejected: one pass with all screens first, which mixes the editor's internals into the entry path.
- **A shared file is reviewed with the first screen that uses it**, as EntryComposer and DraftElsewhereNotice are with NewEntryView; later units review only each screen's wiring of it ([TESTING.md §3.3](/docs/TESTING.md#consumers-prove-wiring)).
- **Connections: read, don't polish.** NewConnectionView and its specs are skipped, since folding connections into related entries ([CHRONICLE_PLAN.md §1.4.13](/docs/CHRONICLE_PLAN.md#connections-folded)) removes them. Connection-specific code elsewhere in Track A (`Entry.target_id`, the connection relation type, new_connection) is read for understanding only, because the fold replaces it. A bug found there still gets fixed.
- **Anchors are reviewed in full**: wording as marked text, and the lock of [PRODUCT.md §4.5.4](/docs/PRODUCT.md#anchored-text-locked).
- **Read the Browser Mode spec closely, and its Cypress mirror against it.** The pairs cover the same cases on purpose ([TESTING.md §3.6](/docs/TESTING.md#mirror-specs)), so the mirror is checked for drift (a case or assertion one has and the other lacks) rather than re-read from scratch. Shared test setup is reviewed in the first unit that runs it.
- **An improvement lands when it's ready, whatever layer it's in.** Pure simplification or reduction usually lands at once, even in a file no unit has reached yet. **Carried inward** holds what's better left: a change that needs the inner file understood first, or one that would swell the change it was found in.
- **What a unit produces.** Each refactor or fix is its own commit, green alone. A unit with nothing to change only moves Status on. Behavior questions go to CHRONICLE_PLAN.md; engineering bigger than a review fix goes under "Toward later plans", below, until it becomes a plan.
- **`utils/format.ts`:** each function goes with the first unit that calls it. Whatever is left closes Track A.

## Units

Each unit lists its source, then the specs reviewed with it. **Verify:** each commit runs npm run typecheck and the unit specs covering what it changed, and each unit ends with the browser and Cypress specs listed. A change to a store, a repository, the editor schema or src/testing/ runs the full component suites.

### Test data across the specs

Consider one pass over every spec against TESTING.md's data rules, before going on with the units: data shared between tests becomes each test's own, and a named value [TESTING.md §2.5](/docs/TESTING.md#hard-code-values) doesn't allow becomes literals. Start with the `EntryDetailView.vue` component pair, whose `PARENT_TEXT` about 20 tests share. Verify: the full component suites.

### Track A: the entry and draft path

1. **NewEntryView and the composer shell.** `NewEntryView.vue`, `EntryComposer.vue`, `EntryDetailsFields.vue`, `DraftElsewhereNotice.vue`, `useSealDraft.ts`, `draftQuery.ts`, plus the detail-field lines `types/entry.ts` gained in d344040. Shared setup: src/testing/ `browserSetup.ts`, `nodeSetup.ts`, `testStorage.ts`, `renderComponent.ts`, `testRouter.ts`, `draftFixtures.ts`, `documents.ts`, and `cypress/support/component.ts`. Specs: `NewEntryView.vue` component and flow pairs, `EntryComposer.vue` pair, `DraftElsewhereNotice.vue` pair, `useSealDraft.test.ts`.
2. **App shell.** `main.ts`, `App.vue`, `AppLayout.vue`, `router/index.ts`, `useLayoutWidth.ts`, `useStoragePersistence.ts`, `useTabLifecycle.ts`. Specs: App.flow pair, `useStoragePersistence.test.ts`.
3. **Timeline and Drafts.** `TimelineView.vue`, `EntryList.vue`, `EntryCard.vue`, `DraftsView.vue`. Specs: `EntryCard.vue` pair, `DraftsView.vue` component and flow pairs.
4. **EntryDetailView.** `EntryDetailView.vue`, `RelatedEntryComposer.vue`. The connections fold rewrites the breadcrumbs. Specs: `EntryDetailView.vue` component and flow pairs.
5. **Composables.** `useDraftSession.ts`, `useMedia.ts`. Specs: `useMedia` pair. `useDraftSession` has no spec of its own yet: see FILE_SPECS.md.
6. **draftsStore.** Spec: `draftsStore.test.ts`.
7. **entriesStore.** The connections fold changes `inputsForDraft`. Spec: `entriesStore.test.ts`.
8. **The entry model.** `reconstructEntryState.ts`, `entryValidation.ts`. The connections fold changes connection gathering and `assertValidRelation`. Specs: `reconstructEntryState.test.ts`, `entryValidation.test.ts`.
9. **Repository interfaces.** `entryRepository.ts`, `draftRepository.ts`, `markSetRepository.ts`, `mediaRepository.ts`. Filter presets ([CHRONICLE_PLAN.md §1.5](/docs/CHRONICLE_PLAN.md#filter-presets)) would delete the mark-set one. Specs: the entry and draft .contract.ts, and the mark-set and media adapter specs.
10. **Persistent adapters and the composition root.** `chronicleDatabase.ts`, `dexieEntryRepository.ts`, `dexieDraftRepository.ts`, `dexieMarkSetRepository.ts`, `opfsMediaRepository.ts`, `repositories/index.ts`. Specs: `dexie*.browser.test`, `opfsMediaRepository.browser.test.ts`.

### Track B: the editor

1. **DocumentEditor.** `DocumentEditor.vue`, `EditorToolbar.vue`, `AnchorMenu.vue`, `useRovingTabindex.ts`. Likely more than one sitting. Shared setup: `anchorFixtures.ts`, `selectTextRange.ts`. Specs: the `DocumentEditor.vue` pair, and the `EditorToolbar.vue` and `AnchorMenu.vue` pairs.
2. **Schema and anchor commands.** `anchorCommands.ts`, `anchorIndex.ts`, `anchorGuard.ts`, `extensions.ts`, `changeSignals.ts`. Specs: `anchorIndex.test.ts`, `anchorGuard.test.ts`, `changeSignals.test.ts`; DocumentEditor's cover the rest. [CHRONICLE_PLAN.md §1.3](/docs/CHRONICLE_PLAN.md#one-document-model) moves the schema out of `extensions.ts`.
3. **The document and anchors.** `entryDocument.ts`, `anchors.ts`. Specs: `entryDocument.test.ts`, `anchors.test.ts`. The document model moves most of both onto nodes.
4. **The trace's read side.** `marks.ts`, `replay.ts`, `markFrames.ts`, `markSetsStore.ts`, `types/markSet.ts`, `documentDiff.ts`, with `traceRecorder.ts` for context. No screen uses these yet; they serve the history view ([CHRONICLE_PLAN.md §3](/docs/CHRONICLE_PLAN.md#history-scrubber)), and `documentDiff.ts` waits on a revision's diff ([CHRONICLE_PLAN.md §D1](/docs/CHRONICLE_PLAN.md#history-diff)). Specs: `marks.test.ts`, `replay.test.ts`, `markFrames.test.ts`, `markSetsStore.test.ts`, `documentDiff.test.ts`.

### Last: condense comments across the repo

Once both tracks are done, one pass over every source file, cutting length first (CLAUDE.md's comment rules).

- Heaviest at planning: `utils/format.ts` 39%, `anchorCommands.ts` 35%, `useDraftSession` 30%, `entriesStore.ts` 24%.
- Compare each file's comments against the docs in CLAUDE.md's table: a fact both state keeps one home, where the write-docs skill's rule 1 puts it.
- Report comment lines per file, before and after, counting `//`, `/* */` and `<!-- -->` lines.
- Then hold the two length rules that take no judgment by lint, in a rule beside `helperOrder.ts`: no line past 100 columns (108 where a citation ends it), and no last line of three words or fewer. On 2026-12-16, 125 comments in 60 files broke one; a trial rule over `fileComments` and `formFaults` found the same 125. A comment of more than one line stays with `commentHook.ts`, as keeping one is a judgment.
- Verify: typecheck, lint.

## Carried inward

Found in one unit and left for the unit that reviews the file.

- **B1:** two EditorToolbar cases were cut from its pair as borderline, to decide when reviewing it: an empty Link address removes the link under the caret (`applyLink`'s `unsetLink` branch), and a pointerdown outside closes More (`handleDocumentPointerDown`). Both go untested until then.
- **B4:** `AuthoringChange` makes `ChangeSignals` optional, but its one app caller passes them all. The looseness serves `traceRecorder.test.ts`, whose calls pass only the signal each case is about. Make them required, with a fixture in that spec, as `DraftChange` did ([TESTING.md §5.2](/docs/TESTING.md#test-only-source)). The case against: the recorder stores signals sparsely, so "a missing signal reads as unset" may be the model, not a test convenience.
- **B4:** `buildFrames`'s `check` parameter exists only so a test can fail it. Proposed: keep it, as the smallest way to reach a build-time check that no real input easily trips. Confirm when reading `markFrames.ts`.

## Toward later plans

Work the review turned up that is bigger than a review fix. Rough notes, kept as they evolve; each becomes a plan when its turn comes.

- **Every file with a spec of its own (from A1):** planned in FILE_SPECS.md.

## Manual check

At the end of each track, in the running app, behavior should be unchanged from before the review, apart from any planned item done along the way.

- **Track A:** write an entry and leave the page. Resume it from Drafts and save it. It shows on Timeline and on its own page. From that page, add a related entry and a revision, reloading between steps: nothing typed is lost.
- **Track B:** in a related entry, highlight one passage, strike another, add wording, attach an image, and save. The parent shows the marks and wording. A revision can't change the text under an anchor.
