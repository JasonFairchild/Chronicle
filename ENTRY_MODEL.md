# Chronicle Entry Model

How entries are shaped, how they relate, and how they change over time. How a writing session is captured, and the draft it lives in until it's saved, is [AUTHORING.md](./AUTHORING.md).

A related entry is not a note stapled to a parent. It is a set of **operations on specific places in the parent**, grouped under one explanation. That idea drives most of what follows.

"Child" means only the tree link: any entry whose `Entry.parent_id` points at another, revisions and connections included. An annotation or update specifically is a **related entry**.

## Two invariants

**No related entry or connection is ever destructive.** A related entry marks passages and adds wording, and never changes or removes the parent's own words; the guard enforces it ("Revising vs relating"). A strike is presentational: the struck words stay. Content changes only through the version chain.

**Timeline membership is a view filter, not a model fact.** Any entry may appear in a timeline; revisions in a filtered timeline are a legitimate view. Marks are not entries and never appear.

## <a id="related-entries"></a>Related entries and anchors

A related entry doesn't store where it points; the parent's own document does, since a position is a fact about the parent, and the entry names only its anchors' ids ([`Entry.anchor_ids`](src/types/entry.ts)). A span op (comment, strike) is an anchor **mark** on the parent's text. Wording an op proposes (inserted wording, including a strike's replacement) is text in the parent's document carrying a wording **mark**, right after its passage. Wording with no passage is a bare insertion, placed by where its text sits.

A shared `anchor_id` _is_ the pairing of wording with its passage — a strike plus its replacement, a highlight plus an inline comment — declared, not inferred from proximity. [`markTyped`](src/editor/anchorCommands.ts) gives typed text the id of the session's own anchor beside it, and [`markAnchor`](src/editor/anchorCommands.ts) keeps anchors from overlapping, which the marks themselves allow ([`extensions.ts`](src/editor/extensions.ts) says why).

**Where an anchor is, in the editor.** The guard, the decorations and the commands all read [`anchorIndex`](src/editor/anchorIndex.ts), so they share one definition of where an anchor is.

There is no replace op. "I would have written this differently" is a strike plus wording sharing its id; a replace op would imply hiding the parent's text, which nothing does.

**Annotation and update are labels, not structure**, for the writer to read and filter by, never for domain logic.

## <a id="anchor-resolution"></a>Anchor resolution

[`reconstructEntryState`](src/domain/reconstructEntryState.ts) looks up each of a related entry's `anchor_ids` in the document of the parent's version being viewed, and the document says what it covers. None is missing: the lock below keeps every sealed anchor in its parent's document, and a related entry is sealed in one write with the version that placed its anchors, so any version shown beside a related entry carries every anchor it names. The fold skips one that doesn't, a backstop for a row written outside the app. There is no fallback ladder, because there is no position to drift.

Live editing needs no resolution: anchors are marks in the document being edited, so a revision renders them natively. Resolution is for a reader reconstructing what a related entry points at.

## <a id="revising-vs-relating"></a>Revising vs relating

Revising an entry's own text and creating a related entry are modes that never mix in one sitting. Text mode is ordinary editing and cannot add anchors. Anchor mode (`DocumentEditor.vue`'s anchor-mode prop) allows only select-then-comment/strike and proposing wording at the caret.

That makes "no related entry is destructive" hold by construction. A guard ([`allowsEdit`](src/editor/anchorGuard.ts)) runs as a filterTransaction in every editor, against a snapshot of the sealed anchors taken as the editor opens ([`sealAnchors`](src/editor/anchorGuard.ts)). A change is refused unless each is still there exactly, so anchored text is locked in every editor ([PRODUCT.md §4.5.4](PRODUCT.md#anchored-text-locked)). In anchor mode it also refuses everything but typed bare text and deleting the session's own wording, letting anchor commands and undo through; a marker (`markTyped`) then gives typed text its wording mark. The guard judges what a change did, never the caret or selection: Backspace just after a passage deletes inside it, and drop, paste, undo and IME change text away from the selection. Paste and drop strip anchor marks in every editor, since the guard itself doesn't refuse a new anchor.

In anchor mode the snapshot is of the session's base; a wrong base would unlock an earlier related entry's anchors, and the seal would write their removal into the parent's next version.

An anchor-mode session seals in one all-or-nothing write ([`EntryRepository.createMany`](src/repositories/entryRepository.ts)). The parent revision it writes is an ordinary revision, told apart only by `Entry.revision_mode`.

**Annotation vs update is derived at seal time**, from the anchors the session placed ([`relationTypeForAnchors`](src/domain/anchors.ts)), so a new_related draft carries no `Entry.relation_type`.

**Before sealing**, a session may still change the anchors it placed ([AUTHORING.md](AUTHORING.md#draft-base-version) says how it knows which). **After sealing, anchors are fixed** in every editor, by the guard above — append-only, like entries. Revising a related entry ([CHRONICLE_PLAN.md §1.4.15](CHRONICLE_PLAN.md#own-anchors)) would reopen its own anchors as ordinary document steps on the parent.

<a id="color"></a>**Color.** Never stored: computed at render time, today by kind (--color-anchor-* in `assets/main.css`), so a scheme added later ([CHRONICLE_PLAN.md §M4.3](CHRONICLE_PLAN.md#color-schemes)) never touches history.

## <a id="version-chains"></a>Version chains

Each entry owns a linear chain: its own content is version one, frozen at creation, and its revisions are versions two onward. Current state is the last version at or before the viewing time, a plain fold ([`reconstructEntryState`](src/domain/reconstructEntryState.ts), into an [`AggregatedEntry`](src/types/entry.ts)).

**The chain never branches.** Each revision records the id of the version it replaced ([`currentVersionId`](src/domain/reconstructEntryState.ts)) in `Entry.base_version_id`, copied from the draft that wrote it, and [`assertValidRelation`](src/domain/entryValidation.ts) refuses one whose base isn't its entry's latest version with a `StaleVersionError`. So each version's predecessor is the one it was written against, not merely the one sealed before it, and a branch that sync ever produced would be visible in the data rather than silently shadowing a version.

Every link carries content, the resulting document snapshot, and `authoring_trace`, how it was typed — identically for an entry and each of its revisions.

A revision is a full-state snapshot of [`VersionedFields`](src/types/entry.ts), seeded from the current version ([`BeginDraftInput`](src/stores/draftsStore.ts)).

## Connections

A connection is a directional edge: `Entry.parent_id` is the source, `Entry.target_id` the destination. Both endpoints surface it ([`ResolvedConnection`](src/types/entry.ts)).

**`Entry.parent_id` alone defines containment; `Entry.target_id` is gathered but never traversed.** Walking `Entry.target_id` as if it were a parent breaks three things: a related entry on a connection folds into both endpoints and counts twice; connections chain, so the walk can cycle, and a visited set makes the result depend on traversal order; and "an entry's subtree" stops being well defined. So a connection's children belong to the connection.

[CHRONICLE_PLAN.md §1.4.13](CHRONICLE_PLAN.md#connections-folded) folds connections into related entries, with targets versioned like content.

## Fields

Every record is an [`Entry`](src/types/entry.ts). What each relation type sets:

| relation      | parent_id | target_id   | writes parent content                      | children |
| ------------- | --------- | ----------- | ------------------------------------------ | -------- |
| `null` (root) | null      | null        | is the base state                          | yes      |
| `annotation`  | required  | null        | never                                      | yes      |
| `update`      | required  | null        | never                                      | yes      |
| `connection`  | source    | destination | never                                      | yes      |
| `revision`    | required  | null        | yes, replacing the latest version it names | no       |

<a id="uuidv7"></a>**The id is a UUIDv7.** `Entry.created_at` has millisecond resolution, so it isn't a total order; a v7 id carries a millisecond timestamp in its leading bits, so ids sort correctly as plain text and every sort tiebreaks on it. It beats ULID on being an IETF standard, and a sequence column would need every storage adapter to agree on one owner. The built-in crypto.randomUUID() emits only v4, so generation is a small helper.

<a id="title-field"></a>**The title is a plain field beside the document**, folded through the version chain like the dates, and never parsed out of content. It is edited in an `<input>`, not as a node in the document, which makes it immune to the toolbar, `## `, and paste by construction. It produces no steps, so it is absent from the authoring trace.

**Location and original_medium are small vocabularies the author grows**, stored as plain strings, so a picker's options are the values already in use ([CHRONICLE_PLAN.md §D8.1](CHRONICLE_PLAN.md#detail-picker)) and can't drift from the data. They are separate fields rather than tags because where and what it was written in are different questions from topic; if tags arrive and this proves wrong, they collapse into tags.

**There is no type or content_format field.** An entry with an image is a document containing an image node, and its content is always a serialized document.

## Considered and rejected

- **Yjs or another CRDT for content.** Character-level history and near-free sync, but the history becomes the library's rather than the app's — the exact thing this project exists to demonstrate.
- **A separate events table with materialized entries.** The entry log already is an event log.
- **Links, or revisions, in their own tables.** A link row couldn't carry prose, be revised, or take children; a revision table would cost the unified `Entry` and revisions in filtered timelines.
- **ProseMirror block ids as anchors.** Node attributes duplicate on split and vanish on merge, and give paragraph granularity where users want a sentence.
- **Injecting repositories with Vue's provide/inject** in place of the composition root's module exports (`repositories/index.ts`). It would isolate app instances running side by side, which a single-user app doesn't have, and Pinia stores can only inject inside an active app. Revisit if that isolation is ever needed, or to give each spec a database of its own: deleting it would fence off its late writes, retiring most of teardown's drain (`testStorage.ts`), at the cost of every store and `useMedia` injecting, and a way for specs to seed that test's instance.
- **Several parents for one related entry.** It is `Entry.target_id` traversed as a parent, so it breaks what Connections lists: anything beneath it is reached twice from an entry above both parents, and an entry's subtree stops being well defined. Several targets, gathered and never traversed, let an entry be about several others without that.
- **Moving a related entry to another parent.** Containment that changes over time makes every subtree depend on when it's read, and the entry's anchors stay in the first parent's document. A related entry stays about its parent for good ([CHRONICLE_PLAN.md §1.4.16](CHRONICLE_PLAN.md#saves-either-side)).
- **Anchors as offsets stored on the related entry**, resolved by a fallback ladder (exact position, mapped through steps, quote search, orphaned). Every failure traced to one cause — a fact about the parent's document stored somewhere else — and moving anchors into the parent deleted the ladder.
- **Wording stored on the related entry**, so the parent only ever gains marks. A bare insertion still needs a node for its position, typing wording needs a field again, the parent at a time T needs each related entry's state at T, and wording loses its writing history.
- **Wording as an atom node** whose attribute an `<input>` rewrote whole on each keystroke, built first. Its events recorded no deletions and missed paste, undo took back the whole box, and the history view could show only whole-wording frames.
- **A guard judging each step's positions against anchor ranges**, built first. It had to settle which steps have a range, whether an edge is inside, how an anchor's pieces join, and the document each step saw, at twice the code, and still mispredicted a step that changes nothing. Judging the outcome against a snapshot replaced it.
- **A DecorationSet of sealed anchors mapped through each change**, in place of reading anchors from each new document. It sees text move but not marks added, so keeping it right means reading steps, which the guard exists to avoid.
- **Sealed anchors as uneditable islands** in the editor (an atom node, contenteditable=false). The trace records the editor's steps against the stored document, so its shape can't differ, and a deletion across an island still needs a guard.
