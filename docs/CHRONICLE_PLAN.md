# Chronicle — Plan

What comes next, and every idea for Chronicle not yet built, in whatever terms make it clear, until it's ready for a plan of its own. A feature that ships moves to PRODUCT.md, rewritten from what it will do to what it does.

**Decided, not yet prioritized** is lettered D, and **May or may not** M, so their numbers stay put as priorities come and go. Ideas go into May or may not the moment they occur, so they stop taking up room in anyone's head.

---

## <a id="next"></a>Next

In order. Each priority names its work in a sentence or two, with why it comes where it does, and cites its section, numbered as it's listed here. One with nothing to add, or with a plan of its own, has no section, and its number stays free. Reorder here as priorities shift, renumbering the sections to match.

1. **Review:** working to understand and own existing code. The longest priority by far, and the rest don't wait on it: review and planned work interleave. In order:
   1. [HISTORY_REVIEW.md](/docs/plans/HISTORY_REVIEW.md): checks and doc changes grown out of a review of past sessions, then [RETRO_RT2.md](/docs/plans/RETRO_RT2.md): what the retro skill's first run found since.
   2. **Question `reconstructEntryState`, and whether a revision is an entry** (§1.2), before [CODE_REVIEW.md](/docs/plans/CODE_REVIEW.md)'s unit 8 reviews it as code.
   3. **One document model** (§1.3). Ahead of connections because it, revising a related entry and the history view all read documents and anchors, and are then written once, on nodes.
   4. **Connections, then revising a related entry** (§1.4), which rewrites code the review would otherwise read twice.
   5. **Question mark sets: filter presets in their place** (§1.5), before [CODE_REVIEW.md](/docs/plans/CODE_REVIEW.md) reads the mark-set repository and store it would delete.
   6. [TESTS_AND_WALKS.md](/docs/plans/TESTS_AND_WALKS.md): tests tied to the docs, mutation testing, and AUTHORING and ENTRY_MODEL as walks. After the priorities above, which reshape the code all three would follow, mark sets included.
   7. [CODE_REVIEW.md](/docs/plans/CODE_REVIEW.md) resumes, in the order it sets.
2. **Seed data carrying a real authoring trace**, so the history view has long, replayable sessions to be designed against.
3. **The scrubbable history view** (§3).

### <a id="question-reconstruct"></a>1.2 Questioning `reconstructEntryState`, and whether a revision is an entry

CLAUDE.md calls current state and state at time T, through it, core features: does that hold up? Today it builds the timeline's roots, `getAggregatedEntry` (EntryDetailView, DraftsView, useDraftSession, NewConnectionView), and `currentVersionId`, but no app caller passes `asOf`; only specs reach state at time T. What does each caller need from it, and is there a simpler shape that serves them? With it: should an entry's identity and place sit apart from its versions, as MediaWiki's page and revision tables do, rather than each revision being an `Entry` row? For: `Entry.base_version_id` and `Entry.revision_mode` mean something only on a revision, and `Entry.target_id`, `Entry.anchor_ids` and children only on anything else; a version could have no children, so `assertValidRelation` would not need to refuse one; the first version would stop being built from the entry's own row; and §1.4 already moves anchor ids and targets into the version. Against: [ENTRY_MODEL.md](ENTRY_MODEL.md#revisions-table)'s reasons for rejecting a revision table, and it touches the types, the Dexie schema and the entry contract, the fold, the seal and many specs. Find out whether it shortens the code, and where it fits around the document model and connections. [PRODUCT.md §2](PRODUCT.md#promises)'s promises hold either way, the version chain staying linear. Whatever is decided changes CLAUDE.md's line, ENTRY_MODEL.md, or neither.

### <a id="one-document-model"></a>1.3 One document model: JSON at rest, ProseMirror nodes in logic

Today the domain reads documents as plain JSON and the editor as nodes, so most questions have two readers: `collectAnchors` beside `anchorIndex`, `docToPlainText` and `walk` beside node methods, and `changeSignals` serializes the whole document on each keystroke for `contentDelta` to walk. Node-testability is no reason to keep them apart: the editor's schema already loads in the node specs (`replay.ts`). What does hold is plain data at rest: Dexie's structured clone drops a class's prototype and can't clone a Vue proxy (`entriesStore.ts`), so stored rows, the `Entry` type and drafts keep content as JSON, and a node is derived from it, as `AggregatedEntry` is from rows.

- **1.3.1 -** **The schema apart from the editor's behavior.** `extensions.ts` mixes the two (the guard, the paste transform), which is why the domain can't import it. A schema-only module in the domain (StarterKit's settings, the media image, the two anchor marks), whose names the domain already owns; the editor adds its plugins on top, so dependencies still point from editor to domain, and one definition can't drift from the other.
- **1.3.2 -** **Parse once, at the boundary, and that is the validation.** `parseDocument` checks only `type === 'doc'`, and rows are immutable, so a malformed document would be permanent. Editor content is valid by construction; seeding, import and sync won't be. `schema.nodeFromJSON(json).check()` runs before a write and where a stored row is read for logic. Versions are immutable, so a parse can be cached by version id indefinitely; start without a cache, since a journal entry parses in well under a millisecond. Nodes stay out of deep reactivity (shallowRef, markRaw), or a proxy breaks the identity a WeakMap cache such as `anchorIndex`'s keys on.
- **1.3.3 -** **Anchors checked at the write, too.** Once a write parses its documents, `EntryRepository.createMany` can hold the lock in the data rather than only in the editor: a related entry's `anchor_ids` are all carried by the revision sealed with it, and a revision keeps every anchor its base carries. §1.4.18 relaxes the second: a revision may drop an anchor its related entry's revision, in the same write, drops too. The fold's skip of an id the version lacks (`reconstructEntryState`) then has nothing left to guard and goes.
- **1.3.4 -** **The schema carries rules readers check today.** A `validate` on both anchor marks' `anchorId` (a non-empty string) refuses a nameless anchor, rather than `anchorIndex` and `collectAnchors` each skipping it; tested once, in the parse's spec. `attrString` and `anchorKind` go the same way.
- **1.3.5 -** **Opening a document the schema rejects.** TipTap logs a warning and shows an empty document (createNodeFromContent). Decide what the app does instead (enableContentCheck and an error state, say) before any rule tightens.
- **1.3.6 -** **What collapses.** `collectAnchors` becomes a projection of `anchorIndex`; `docToPlainText`, `walk`, `collectMediaRefs` and `isEmptyDocument` become node reads (textBetween with leafText, descendants), weighed against TipTap's generateText; `changeSignals` compares nodes instead of serializing. Cards and the drafts list could then show the document's start with its formatting (§M1.7).
- **1.3.7 -** **Costs.** Broad: the domain, the stores and their specs, whose JSON fixtures can stay and be parsed. Malformed data throws where it was skipped, hence deciding the loading behavior first.
- **1.3.8 -** CLAUDE.md's src/editor/ landmark is rewritten with it, to say where the schema lives.
- **1.3.9 -** **Traces too.** Nothing checks at runtime that a replay reproduces the entry's content. A step that fails ends a mark set early, and a missed step can replay silently to the wrong document. A built set should compare its last document to content and record whether it is complete, which is how the history view knows where to say a session's history ends (§3).

### <a id="connections-and-revising"></a>1.4 Connections, then revising a related entry

Connections come first, and the rest of revising a related entry follows on the two foundations they share, both laid by §1.4.13: a related entry's anchor ids and targets as part of its version, so the fold reads them from the version viewed rather than the entry's own row, and a draft whose anchor-revised documents are one list keyed by entry. One plan covers both and the modes as routes (§1.4.23), in whatever order it works out.

#### Connecting entries

Replaces [PRODUCT.md §4.6](PRODUCT.md#connections): a connection stops being its own kind of entry and becomes something any related entry can do.

- **1.4.1 -** **A connection is a related entry that also points at other entries**, its targets. "Connection" stays the word for the line, not for a kind of entry.
- **1.4.2 -** **It's written in three columns**: the entry it's about, the connection, and one target, with passages highlightable in both outer columns as in [PRODUCT.md §4.4](PRODUCT.md#writing-related). A picker in the third column chooses the target: a new one, or, when revising, one it already has.
- **1.4.3 -** **Its highlights in the entry it's about are one set for the connection, not one per target**, and each target has its own. A different passage relating to a different target is a second connection.
- **1.4.4 -** **Saving revises whichever of the three changed, together**: the connection, and the entry or target if something was highlighted in it, which gains a version with its text unchanged, as in [PRODUCT.md §4.4.6](PRODUCT.md#related-entry-save). A session works on one target at a time, and its draft is outstanding against all three ([PRODUCT.md §4.8.6](PRODUCT.md#one-draft-per-entry)). Revising a connection's highlights builds on revising a related entry (§1.4.14).
- **1.4.5 -** **Switching the third column to another target** is free until something in the current one has changed. After that, switching first warns that this session's changes there will be dropped; the connection's writing and its highlights in the entry it's about stay. A target with a draft of its own open can't be picked or removed until that draft is saved or discarded, and says so.
- **1.4.6 -** **A light connection needs nothing written.** **Connect to…** on an entry draws the line in one step; revising it later can add the explanation.
- **1.4.7 -** **Several targets**: one connection can point at several entries, so "these three circle the same thing" is one entry rather than three connections. Targets are picked one at a time, since not every one is known at once.
- **1.4.8 -** **After saving, targets change only by revising the connection**, in the same three columns, so adding or removing one waits while a draft on the connection is open ([PRODUCT.md §4.8.6](PRODUCT.md#one-draft-per-entry)). Removing a target removes what was highlighted in it, so when there's anything, a warning says so first; it all stays in the target's history. **Add target** is offered on any related entry, so one with no targets becomes a connection when it gains its first.
- **1.4.9 -** **Either end, viewed as it stood before a change, still shows the old line**, and the connection's versions show every change. Neither end is written to unless a passage in it is highlighted, so the connection alone carries the line's history, as a related entry alone carries its own.
- **1.4.10 -** **A connection whose targets are all removed** stays with the entry it's about, as an ordinary related entry. A light one, with nothing written, leaves current views and stays in history.
- **1.4.11 -** **The entry a connection is about never changes**, as for any related entry (§1.4.16). One started from the wrong entry is fixed by removing its targets and connecting again from the right one.
- **1.4.12 -** Open: **whether a top-level entry may have targets**, so a new entry can point at older ones without being about any one of them. "These three circle the same thing" has no natural entry to be about. Lean yes: it's one rule fewer.
- <a id="connections-folded"></a>**1.4.13 -** **Connections folded into related entries.** Targets join `VersionedFields` as a list, and `Entry.target_id`, the connection relation type, `NewConnectionView.vue` and the new_connection draft kind go. Once targets can change, a label stored on the row can't say what an entry is now, so annotation, update and connection derive from the current version, as §1.4.17 already needs for the first two; the stored kind is only related or revision. An unhighlighted connection writes nothing to either end, so what points at an entry is found only in connections' versions: the targets index covers every version, not just the current one, or a removed line vanishes from the history of the entry it pointed at. Lookups, `EntryRepository.listDescendants`'s frontier included, fetch every connection that ever pointed in, and the fold decides which still do at the time viewed. Unifying `EntryDetailView.vue`'s breadcrumbs was tried and dropped as not worth a two-caller helper; revisit it here, where a connection's breadcrumb becomes a related entry's plus its targets. For highlighting in a target, a related entry's anchor ids must say which entry's document each marks (today always the parent; the shape is settled here), one `EntryRepository.createMany` seals the connection with an anchor revision of each end that changed, and §1.4.20's draft, outstanding against two entries, becomes one outstanding against a list. The draft kinds are listed twice, in `BeginDraftInput` and `DraftOf`, so new_connection leaves both. A draft's kind then says only what its entry becomes, matching the stored relation, and the documents it anchor-revises sit beside it as one list keyed by entry: today's `parent`, §1.4.16's parent of a related entry being revised, a connection's target. What now asks `kind === 'new_related'` to mean "has a parent document" reads the list, so neither a revised related entry nor a target adds a kind. `sameVersion` lists versioned fields by hand and must gain targets, or a targets-only revision is refused as no change. Decide here whether `assertValidRelation` refuses a target that names a revision, at one read per target: today nothing does, and such a link would open one frozen version as if it were a whole entry.

#### <a id="revising-related"></a>Revising a related entry

- <a id="revise-reopens"></a>**1.4.14 -** **Revise** on a related entry reopens the two-pane experience of [PRODUCT.md §4.4](PRODUCT.md#writing-related) rather than plain editing: the parent's latest version on the left, the related entry's latest version on the right.
- <a id="own-anchors"></a>**1.4.15 -** On the left, the related entry's own anchors behave like ones placed in the current session: return to one, switch highlight/strike, edit or remove wording, or remove the anchor, each an ordinary document step on the parent, as placing one is. They can also be reshaped while keeping their identity and their wording: unmark part of one to shrink it, or extend it over adjacent text. New anchors can be added. Every other related entry's anchors show but can't be touched, and nothing else on the left can change, as in any related entry.
- <a id="saves-either-side"></a>**1.4.16 -** Saving revises whichever side changed, together: the related entry, the parent's anchors, or both. It stays about its parent for good ([ENTRY_MODEL.md](ENTRY_MODEL.md#no-reparenting)); it can't be revised into a freestanding entry.
- <a id="kind-follows-anchors"></a>**1.4.17 -** Annotation or update follows its current anchors, so a revision that removes its last strike and wording makes it an annotation.
- <a id="one-way-to-remove"></a>**1.4.18 -** This is the one way to remove an anchor, since [PRODUCT.md §4.5.4](PRODUCT.md#anchored-text-locked)'s lock keeps every other editor off it.
- **1.4.19 -** Anchors stay exclusive ([PRODUCT.md §4.4.12](PRODUCT.md#anchors-exclusive)): a passage belongs to at most one related entry, so a lock never has two owners. Saying something different about an anchored passage means revising the related entry that holds it.
- <a id="outstanding-against-both"></a>**1.4.20 -** Revising a related entry is a draft like any other ([PRODUCT.md §4.8](PRODUCT.md#drafts)), listed as a revision of it, and is outstanding against both it and its parent.
- <a id="grouped-anchors"></a>**1.4.21 -** Reading a parent with several related entries offers its anchors grouped by related entry.
- **1.4.22 -** Open, half-explored: **a related entry's own anchors as the one concept for what a session may touch.** Today it is "not in the base" (the guard's snapshot, `anchorsPlacedSince`), and §1.4.15 adds "minus the related entry's own". One rule could cover both: the entry's saved `anchor_ids` plus those placed since the base, filtered to what's present at seal (an append-only list needs no undo tracking). The same list feeds grouping by related entry (§1.4.21) and numbering (§M4.5).

- <a id="modes-as-routes"></a>**1.4.23 -** **`EntryDetailView.vue`'s modes as routes.** One view reads an entry, revises it and composes a related entry, with two sessions kept exclusive only by each mode's v-if hiding the other's buttons; §1.4.14 adds a fourth mode, and the shared header already has to know which is open (`composing`, a task-named heading, the meta line moving into the parent's column). So /entries/:id, /entries/:id/revise and /entries/:id/relate, with revising a related entry reusing the relate page, and where a connection is written decided with the fold. Each page owns one session and heads itself: the `props.id` reset watch, the exclusion and the header's mode checks go, the URL says what's open, and Back leaves it, abandoning as unmounting does today, so the draft survives. `RelatedEntryComposer.vue` takes the parent's heading and meta line as props, so it moves unchanged. The cost is the outstanding-draft check (`outstandingDraft`, `resumedInstead`): it moves to a composable or a route guard, and DraftsView and `?draft=` links name the route a draft's kind opens in. The view's specs split by page, as their heading tests already divide.

### <a id="filter-presets"></a>1.5 Mark sets replaced by filter presets

A question first: whether it holds up, then doing it or dropping it.

- **1.5.1 -** **Store the policy, not the frames.** A writing history is one continuous chain, and a preset is one way of cutting it into frames, such as how often it stops. `deriveMarks` already reads marks from the immutable log under any policy.
- **1.5.2 -** **Picking between presets while scrubbing.** A writer likely settles on a few global presets they like, perhaps with a one-off choice for a single view; customizing them in depth comes later. Re-reading an old session under new rules is switching presets, where today each retuned policy stores a new set (`createMarkSet`). Open: whether the writer sees them at all.
- **1.5.3 -** **Frames rebuilt in memory** when the history opens or a filter changes. A filter re-derives rather than hiding rows: merging and deletion runs move with the policy, and each frame's changes are measured from the previous mark shown. That's `buildFrames`, measured at 111 ms for 31.5k events and 696 marks ([AUTHORING.md, "A frame stores only its net change"](AUTHORING.md#net-frames)).
- **1.5.4 -** **Gains.** The mark-set table, repository and adapter go, leaving three repositories, and a draft in progress plays through the same path (§M2.4). A frame that is never stored can keep the document `buildFrames` already reaches, so a frame's net step, the `reproduces` check and `documentsFromFrames`, which exist to make a stored frame small and provably right, go too.
- **1.5.5 -** **Loses:** opening a long history replays it rather than reading one row. A cache of built frames keyed by entry and policy, in memory or in browser storage that may be evicted freely, could hide that without being a store anything depends on.

### <a id="history-scrubber"></a>3 Scrubbing an entry's history

A view of one entry that can be dragged back through time, showing the entry as it stood at each moment — across versions and, within a writing session, at each bookmark ([PRODUCT.md §4.1.5](PRODUCT.md#bookmark)). It plays as a chain, one frame per bookmark: the document grows or recedes mark by mark, each frame's change highlighted, deletions struck through. It should feel like the global timeline, not a separate tool. What it plays ([PRODUCT.md §4.10](PRODUCT.md#writing-history)) can already be computed; the view is what's missing. If a session's history can't be replayed all the way to what was saved, the view says where it ends rather than stopping silently.

Paint each frame with a read-only editor view and a DecorationSet built from its `FrameChange` ranges: no injected marks, no hand-built HTML. Hold frames' documents as ProseMirror nodes, not JSON (`documentsFromFrames` returns JSON today): consecutive documents share every node that didn't change, so a session's frames cost about one document plus what changed, and scrubbing either way is an index. Scrubbing across versions gives `EntryVersion` its first real reader, so make `AggregatedEntry` the current `EntryVersion` plus identity, place in the chain and relations, rather than a `version` block that repeats its `at` and `revision_id`. Explore deriving the change signals in the replay that builds frames, rather than storing them on every edit. An edit event would keep only its steps, `at` and `is_paste`, the one signal the steps don't hold, and `contentDelta`'s walks of the whole document on each keystroke would go. Comparing documents per event would be slow over a long session, so it rests on classifying steps, which marked-text wording makes workable: an anchor change is a step whose mark type says so. Pairs with filter presets (§1.5), which replay on every open anyway.

---

## <a id="decided"></a>Decided, not yet prioritized

### <a id="history-diff"></a>D1 Showing what a revision changed

When looking at a revision, show what changed since the version before it — additions and removals marked the familiar way. A renamed title shows as its own plain-text change. A change of formatting alone shows too, as formatting rather than as words, so a bold-only revision never reads as having changed nothing. Open: comparing any two versions, or several; whether anchor ops belong in such a view; and whether it opens where the scrubber (§3) does, or is folded into it, the scrubber's whole span read as one change.

A revision's diff comes from its frames: treat a whole session as one frame of the mark-set builder; `diffDocuments` (no production caller yet) is then only for a revision with no trace.

### D2 Known gaps

- **D2.1 -** **A related entry's own page doesn't show what it marked.** It says which entry it's about, but its strikes and highlights show only on that entry, so landing on it after saving ([PRODUCT.md §4.4.6](PRODUCT.md#related-entry-save)) doesn't show what was just done. Likely fix: keep some of that entry, and what was marked, in view.
- **D2.2 -** Open: saying why an edit over an anchor did nothing ([PRODUCT.md §4.5.4](PRODUCT.md#anchored-text-locked)). Likely a message on hovering a locked anchor, or one shown when an edit is refused, with controls left enabled.
- **D2.3 -** Open: hiding the anchor menu over a selection where none of its actions could do anything, as on a sealed anchor, once that message says why.
- **D2.4 -** **Details count as work in a draft.** Whether a draft holds anything worth keeping reads only its words and anchors (`isBlankDraft`, `draftHoldsWork`), so details filled in before any words are lost: a new entry's are never saved as a draft, a draft holding only them is removed when left ([PRODUCT.md §4.8.6](PRODUCT.md#one-draft-per-entry)), and another tab replacing it offers nothing back. Likewise a revision emptied of every word is removed when left, though it differs from where it started.

### <a id="finding"></a>D3 Finding things

- **D3.1 -** Full-text search across entries, related entries, and connections.
- **D3.2 -** Filtering by kind, date range, tag, and whether an entry has been revised.
- **D3.3 -** **Tags**, as a real filterable thing rather than a note inside the text.
- **D3.4 -** Open: **a stored text column** for search to index, derived at seal, as `media_refs` is. Drafts still flatten live, so it doesn't replace `docToPlainText`. A hit in wording could be attributed to the related entry that proposed it, read from its `anchorWording` mark.

### <a id="timeline-views"></a>D4 Timeline and graph views

- **D4.1 -** **What the timeline becomes:** visual rather than a list, likely horizontal, showing entries as cards under the writer's own filters and search (§D3). Today it's a plain list ([PRODUCT.md §4.2](PRODUCT.md#timeline)).
- **D4.2 -** Ordering by when entries were added or by when things happened.
- **D4.3 -** Choosing what the timeline contains: titled related entries as cards of their own, and revisions as their own cards (how often was this reworked?) or hidden.
- **D4.4 -** **A graph view**, a view of its own beside the timeline: entries as nodes, connections as lines. Open: how a connection with several targets is drawn.

### D5 Getting things in and out

- **D5.1 -** Importing existing writing, in some form (§M7 has the candidates).
- **D5.2 -** Export and backup of the whole archive in a form that outlives the app, and restoring on a new device.
- **D5.3 -** Open: **automatic backup to a folder the writer picks** (File System Access; Chromium desktop only), so clearing the browser ([PRODUCT.md §4.9.1](PRODUCT.md#persistent-storage)) can't take the only copy, and a synced folder gives an off-device one without Chronicle touching a network. Incremental by nature, since entries never change. Elsewhere it falls back to a downloaded file.

### D6 The app itself

- **D6.1 -** Finished light and dark themes, with a switch that remembers the choice.
- **D6.2 -** A polished install experience, on a phone home screen or a desktop.
- **D6.3 -** **No failure is silent.** An error the screen in use doesn't handle itself still reaches the writer, as a plain app-wide notice, never only the console. Failures with a known way forward (a draft changed in another tab, one that can't be reopened) stay where the writer can act on them.
- **D6.4 -** **An error says it's an error, not only in red.** Each one gets an icon, and a screen reader hears "Error:" before the message, from text hidden on screen, so the kind comes first for everyone. One shared message replaces the hand-written ones. Anything shown in red is announced as an error; today the notice for a draft on a replaced version is red but announced as a polite status. Polite notices stay on the page and change only their words, since one added with its words already in it may not be read out.

### D7 Responsiveness — Later, in one pass

Chronicle is built for a desktop window first. Fitting narrow screens happens later, all at once, rather than page by page as each is built, so until then a page needn't be laid out with a phone in mind. Ideas for that pass collect here:

- **D7.1 -** Side-by-side columns (a related entry's two, a connection's three) show one at a time, with a way to switch between them.

### D8 Details

- **D8.1 -** **Where** and **written in** ([PRODUCT.md §4.1](PRODUCT.md#new-entry)) offer the values already used, read from the data ([ENTRY_MODEL.md](ENTRY_MODEL.md#location-and-medium)), as well as taking a new one, so one place isn't spelled two ways.

### D9 SQLite WASM + OPFS

The preferred long-term backend, for SQL's queries (subtrees, and full-text search for §D3), rules held in the data (a trigger refusing to change an entry), and an archive that is one file, copied whole as a backup and opened by a desktop shell (§M10.5). Deferred until the Dexie path has been used in anger. It doesn't change durability: OPFS is the same site storage as IndexedDB, evicted and cleared by the same rules, so persistent storage and backup answer data loss, not the engine.

Dexie also serves two tabs at once ([PRODUCT.md §4.8.7](PRODUCT.md#two-tabs)) with no setup. SQLite's own OPFS storage needs cross-origin isolation headers for that, and its header-free one serves one tab at a time; wa-sqlite's header-free one serves several, though deadlocks have been reported. Which to use is chosen with the work. [README.md, "Storage sits behind four repository interfaces"](/README.md#repository-interfaces) says what the swap touches and what proves it.

---

## <a id="maybes"></a>May or may not

### M1 Seeing the shape of things

- **M1.1 -** An optional nudge toward titling where an unnamed entry would cost legibility later (a many-target connection, anything a graph view must label). A nudge, never a requirement.
- **M1.2 -** Navigating by connection rather than by time.
- **M1.3 -** Stepping from an entry to the one before or after it in time.
- **M1.4 -** One entry's whole subtree as an activity stream: everything that ever happened to it, in order.
- **M1.5 -** Expanding related entries past the immediate ones, on demand.
- **M1.6 -** Pinning or color-coding the entries that matter.
- <a id="formatted-previews"></a>**M1.7 -** **Formatted previews** on cards and the drafts list: the start of the document through generateHTML (@tiptap/core) and the editor's own schema, clipped by height. An `inert` container keeps its links and headings out of interaction and the accessibility tree (the card's aria-label names it), at the cost of find-in-page. The document CSS leaves `DocumentEditor.vue`'s scoped styles to be shared. Images are left out, or shown as thumbnails.

### M2 Writing history

- **M2.1 -** **Scrubbing backward** could fade later marks out after a slight delay rather than cutting them.
- <a id="zoom-scrubber"></a>**M2.2 -** **Zooming in on the scrubber:** between two bookmarks, replay one keystroke at a time. More curiosity than reading tool, but the capture already supports it. Replaying forward from the earlier bookmark can keep each keystroke's inverse as it goes, so stepping back is as cheap as stepping forward.
- **M2.3 -** Turning capture off.
- <a id="draft-history-view"></a>**M2.4 -** **The history view on a draft in progress:** §3's scrubber in a collapsible section of the composer, playing the session's live log, for the writer curious how writing history is made. Marks are derived from the log, so it can stop at them before anything is saved. Bookmark this moment would move into its header, visible even while it's collapsed. Beyond the scrubber, it needs a live feed of the log and a replay that keeps up with typing.
- **M2.5 -** **Sittings:** a draft picked up again later records that it was, so the history view can show how many sittings a piece took. Without it, a return is only a long pause, indistinguishable from a tab left open.
- **M2.6 -** **`documentsAt` and `buildFrames` taking a base and events rather than a `ReplayLog`**, now that a trace doesn't carry its base: the interface goes, and so does building one just to call them (`markSetsStore.ts`). Most of the cost is the replay and markFrames specs' `record` helpers, which return one, so do it when those specs are next simplified.

### M3 Drafts

- **M3.1 -** **Archiving a draft instead of discarding it**, which frees its entry for another draft ([PRODUCT.md §4.8.6](PRODUCT.md#one-draft-per-entry)) without losing what was written; an archived draft still never reaches the timeline, so the promises hold. It keeps its text and authoring trace as-is. Restoring is best-effort: a related entry's own text always comes back, but anchors whose parent has since changed are dropped for the writer to place again. Archived drafts can still be deleted for good, so old ones don't pile up.
- **M3.2 -** **Keeping a draft that ends where it started**, which is removed when left ([PRODUCT.md §4.8.6](PRODUCT.md#one-draft-per-entry)), since saving it would add a version identical to the last. Archiving could keep it, as a session with a history and no result. Or it could be saved, writing history and all: one check, whether the draft recorded an event or changed a field beside the document, would decide both Save and whether a draft left unsaved is kept, replacing `sameVersion` (whose hand-kept field list §1.4.13 extends) and `sameDocument`.
- **M3.3 -** **A draft that can't be reopened** can only be read ([PRODUCT.md §4.8.5](PRODUCT.md#draft-cant-reopen)), and until it's discarded it still blocks its entry. Once archiving exists, it could be archived automatically, freeing the entry, and never restored to editing. Or, if its entry hasn't moved past the version it started from and its trace still reads as a sensible sequence, the writer could carry its history onto a fresh draft under a start time they estimate, knowing the history's timing is a guess.
- **M3.4 -** **More kinds of damage, each named.** A start time that won't parse is the only damage a draft is shown read-only for. Others may join it as they're found, each one specific, rather than any failure to reopen counting as damage: a draft a bug failed to open would then offer only Discard, though nothing in it was wrong.
- **M3.5 -** **Rebasing a stale draft** instead of refusing its save: map its steps through the intervening revision's, as ProseMirror's collab rebase does. Its trace would then start from an older version than its revision replaces, so it would have to name that version itself.
- **M3.6 -** **A schema version on drafts and traces**, once real data must survive a schema change, so a resume or a replay knows its steps are old rather than failing on them.

### M4 Making anchor ops unmistakable

Ordinary formatting, strikethrough and underline included ([PRODUCT.md §4.1.6](PRODUCT.md#strike-is-formatting)), can look like what an anchor op renders, so an anchor op has to be distinct through its own presentation. Today that rests on underline-plus-color wording; raised wording, below, would be stronger.

- **M4.1 -** Ordinary highlighting, belonging to no related entry, would collide with a highlight's yellow.
- **M4.2 -** Arbitrary text color, if ever added, would weaken the underline-plus-color signal.
- **M4.3 -** Anchor color schemes as a display setting, possible since color is never stored ([ENTRY_MODEL.md](ENTRY_MODEL.md#color)): by op kind (today), auto-assigned per related entry, user-defined palettes, or by tag once tags exist.
- <a id="raised-wording"></a>**M4.4 -** **Raised wording**, above the line over a caret as a proofreader marks it, once long wording no longer overlaps the text after it. Per anchor op, not one mode for everything: a strike with replacement wording reads naturally inline, and added wording that doesn't flow with the original reads better raised, so the writer could set it per op. Raised wording would show inline while the cursor is in it, since typing into text positioned out of flow is unreliable.
- <a id="numbered-anchors"></a>**M4.5 -** Numbering anchor ops so a passage and its explanation are obviously paired: per related entry, in document order, which under [PRODUCT.md §4.5.4](PRODUCT.md#anchored-text-locked)'s lock changes only while that entry is being revised.
- **M4.6 -** Hovering an anchor shows which related entry it belongs to; a preview of it sitting near its passage.
- **M4.7 -** An overall "current state" presentation of an entry with all its related entries' anchors shown together.

### M5 Extending what can be anchored

The anchor menu ([PRODUCT.md §4.4](PRODUCT.md#writing-related)) is contextual so these have somewhere to land:

- **M5.1 -** Anchoring to an image or caption. Images are block atoms, so this needs node-level anchor attributes rather than a mark.

### M6 Images

- **M6.1 -** An image attached to the entry as a whole rather than placed in its text ([PRODUCT.md §4.7](PRODUCT.md#images)): either standing apart from its versions, or added as a version of its own.
- **M6.2 -** **Reclaiming unreferenced images.** An image attached in a draft that was discarded, or removed before sealing, stays in OPFS with nothing naming it. Reclaiming deletes each stored id that no saved version's `media_refs` and no open draft names, which brings back `MediaRepository.list` and `delete`, left out until then. An image a saved version carries is history and is never deleted.

### <a id="in-and-out-maybes"></a>M7 Getting things in and out

- **M7.1 -** Importing scanned journal pages or photos as an unfiled queue, turned into entries one at a time with your own context and dates — never bulk-creating entries nobody has read.
- **M7.2 -** Reading text off a scanned page to pre-fill a draft, still ending in human review.
- **M7.3 -** Importing from other journaling apps or plain text files.
- **M7.4 -** Printing or exporting one entry with its related entries and history attached.

### M8 The writing experience

- **M8.1 -** Voice dictation.
- **M8.2 -** A distraction-free mode; templates or prompts for recurring kinds of entry; keyboard-first navigation throughout; checklists.
- **M8.3 -** Smart links with previews for common sources — above all, scripture references showing the full verse on hover (needs a network or a local cache; configurable?).
- **M8.4 -** **IME typing inside the session's own passage.** An input method's composition (Japanese, say, or an Android keyboard composing a word) is written by the browser at the caret and never reaches handleTextInput, so it isn't sent to the end of the wording: its first character stays in the passage, splitting it. Android keyboards compose ordinary words, so it may reach everyday typing there; unchecked. Fixes: move the caret to the wording's end on `compositionstart` (small, but browsers differ on honoring a selection change then), or move the composed run after `compositionend` (a second typing path). Refusing it in the guard leaves stray characters, as deferring the marker would. Neither runner drives a real IME, so either is checked by hand.
- **M8.5 -** **AI help built in, to some degree,** with prompts started in Chronicle, and the prompts used, their timing, and perhaps their writing kept in the writing history, perhaps with the whole AI session archived beside the entry for reference. Writers will use AI anyway and paste what it wrote; built in, how a piece was helped becomes part of how it came to be. [PRODUCT.md §2.5](PRODUCT.md#deliberate-history) still holds: nothing it writes reaches history until the writer saves it. Open, among much else: unless the model runs on the device, writing leaves it, against the promise that it never does, so it would be opt-in.

### M9 The app itself

- **M9.1 -** Onboarding for a new, empty archive.
- **M9.2 -** **A setting for the page the app opens on**, so the writer chooses where they land rather than always on New entry.
- **M9.3 -** An honest account in the interface that nothing is ever deleted, so that promise is discoverable.
- **M9.4 -** **An anchor index per top-level block**, only if a profile shows `anchorIndex`'s walk per edit matters: an edit leaves the other blocks' indexes shared, so a rebuild reads only the changed paragraph.

### M10 Bigger, later, maybe

- **M10.1 -** Audio and video entries.
- **M10.2 -** Ambient context (place, weather), probably from a third party rather than stored automatically.
- **M10.3 -** Encryption of the local archive.
- **M10.4 -** Syncing across devices, opt-in. Directly between the writer's own devices, it may keep the spirit of the promise that writing never leaves the device; through a server, it wouldn't.
- <a id="desktop-shell"></a>**M10.5 -** A desktop application shell (Tauri, say), holding the SQLite database as an ordinary file, beside the PWA rather than replacing it.

### M11 Testing

- <a id="end-to-end"></a>**M11.1 -** **An end-to-end layer** (Playwright, whose pages in one context share IndexedDB) for what component specs fake: a real second tab, a real reload, the browser's own `pagehide`. Specs stand in a second Pinia over the same database for the other tab, and dispatch `focus`, `pagehide`, `beforeunload` and `visibilitychange` in place of switching, hiding or closing one. Check Cypress's multi-tab support when this starts.
- **M11.2 -** **A Vitest Browser Mode vs Cypress write-up**, the reason every spec is mirrored. Notes so far: `write-tests/mechanics.md`.
