# Chronicle Authoring

How a writing session is recorded, where it lives until it's saved, and how it is read back as marks and frames for the history view. The entries it seals into are [ENTRY_MODEL.md](./ENTRY_MODEL.md).

## <a id="authoring-capture"></a>Authoring capture

A session is captured as ProseMirror **steps**, not repeated documents. A step is the smallest serializable description of a change: deleting a word is one step of about 45 bytes, and formatting is captured inherently. Steps serialize to JSON, apply to produce the next document, invert, and compose into a mapping that relocates positions across documents.

The session's end state is stored as a full snapshot and is authoritative. If a schema change ever makes old steps unreplayable, what's lost is fine-grained scrubbing for that session, never content.

**Replaying a sealed trace from its base version reproduces the entry's content exactly.** So every step the editor applies is recorded, including those a plugin appends (an autolink, the paragraph kept after a trailing heading). Steps a plugin appends to a transaction that changed nothing itself are scaffolding: `DocumentEditor.vue` holds them for the writer's next change rather than starting a session with them. Replay (`replay.ts`) uses the editor's own schema and stops at the first step that won't apply. A browser test in `DocumentEditor.vue`'s specs holds the exactness.

**The trace is an event log.** `AuthoringTrace` holds events in order: an edit carries one transaction's steps plus the signals read off it (`ChangeSignals`); a manual event is a bookmark the writer asked for, with the composer's Bookmark this moment button. The document the first event applies to is the entry's base version, the row its `Entry.base_version_id` names, or the empty document for an entry that names none, since only a revision does (`markSetsStore.ts`, the one place a sealed trace is replayed). Each event's `at` is milliseconds since `started_at`; the recorder floors its clock at the last `at` used, across reloads too, so `at` never decreases but can tie. The log's order is the total order.

**Signals are stored, not re-derived.** Most need a replay to derive: `removed_chars` is measured against the document before each step; `is_formatting`, `is_anchor_op` and `media_changed` compare before and after; `is_paste` isn't in the steps at all. `inserted_text` is readable from step JSON, but storing it keeps marks working even if a schema change makes steps unreadable. Signals are stored sparse — a missing one reads as false, `0` or `''` — since all six would add about 120 bytes to a keystroke's 85.

**Signals are outcomes, not provenance.** `is_anchor_op` is set iff the document's set of anchor ids and kinds changed ([`contentDelta`](src/domain/entryDocument.ts)), so undo and redo count without reading transaction meta, and typing wording never does — it's typing, marked like prose. `is_paste` comes from ProseMirror's uiEvent meta, so a paste into wording counts and a drop or the image-attach path doesn't; `media_changed` from `!sameMedia`, so attaching and removing both count.

One recorder captures every stream: in anchor mode the parent's provisional document and the related entry's prose are two `TraceRecorder` instances. Anchor mode limits what the _editor_ can produce ([ENTRY_MODEL.md, "Revising vs relating"](ENTRY_MODEL.md#revising-vs-relating)), not how it's recorded.

A trace belongs on any typed entry, not only revisions, so a first draft is captured the same way.

## <a id="marks"></a>Marks

**Durability and marks are separate jobs.** Every event is persisted, constantly, to never lose work; marks identify the moments worth stopping at when reviewing how something was written.

**Marks are derived from the log, never stored with it.** `deriveMarks(events, policy)` (`marks.ts`) reads them in one pass, so a recorded session can be read under any policy, including one written after it. A mark is `{ at, index, reasons }`, where index counts the events before it: the marked document is `events.slice(0, index)` applied to the base. Reasons are `pause | paste | media | deletion | punctuation | pattern | interval | format | anchor | manual`, all tunable (punctuation is a configurable character set, pattern a user-supplied match, empty by default). A mark can carry several, ordered by priority so `reasons[0]` is the one to show. Marks closer than `minMarkGapMs` merge into one at the end of the cluster, so bolding eight words one at a time is one stop; a manual mark never merges.

Deletion is judged in retrospect: a run of deletions is marked when it ends — at the next edit that removes nothing, the next deletion after a pause, a manual mark, or the end of the log — at the run's last deleting edit, so one mark covers everything removed in one go.

## <a id="mark-sets"></a>Mark sets

A mark set is one entry's session read under one policy: the policy, a name that is only a label, `MarkSet.base_content`, a copy of the trace's base kept as a cache so playback reads one row, and one **frame** per mark. It is what the history view plays.

```ts
interface MarkFrame extends AuthoringMark {
  net: { steps: unknown[] } | { document: EntryDocument }
  changes: FrameChange[] // { kind: 'added' | 'removed' | 'formatted' | 'anchor', from, to, removed? }
}
```

**A frame stores only its net change** since the previous mark: one replace step over the range where the two documents differ (findDiffStart/findDiffEnd). Viewing applies each frame's step in turn from `MarkSet.base_content` (`documentsFromFrames`), so storage is about the final document plus what was deleted along the way. Each step is checked at build time; one that doesn't reproduce the document is stored as the document itself, so every frame is right by construction. Measured on a session of 31.5k events and 696 marks, frames took 191 KB against 12 MB for a document per frame, built in 111 ms and played back in 11 ms, so there are no keyframes.

**`MarkFrame.changes` come from the steps, not a text diff**, which would miss formatting and anchors and guess where a repeated word went. Text and node changes come from ChangeSet (@tiptap/pm/changeset), which also cancels anything typed and deleted again before the mark. Mark and rewrapping steps don't register there, so their ranges come from the steps, mapped forward and clipped to where the documents differ. Positions are ProseMirror positions in that frame's own document and never leave it — deliberately not the `docToPlainText` ruler search and diff use. Comparing two versions, where no steps may exist, stays `diffDocuments`' job.

**Sets are a cache, so they may be deleted.** A set regenerates from the immutable trace, its base and its stored policy. Retuning makes a new set beside the old one. A default set is built lazily, the first time an entry's sets are loaded (`markSetsStore.loadMarkSets`), never at seal time, so a writer who never opens an entry's history pays nothing. A draft has no set: its log is still growing, so it reads `deriveMarks` directly.

## Three stores

Entries are permanent and append-only and receive only finished entries. A session in progress can't write there without rewriting one row per keystroke or creating thousands, so it accumulates in a separate **draft** store keyed by session. Mark sets are the third store, kept apart because they're derived and deletable, which no entry is.

## <a id="drafts"></a>Drafts

The draft store is persisted through the same local-first layer as entries, flushing 300 ms after the first unsaved change, and so at that interval through continuous typing. This is autosave and unrelated to marks. Its event logs are append-only while the session runs; the only thing that disappears is the whole row, removed when it is sealed or discarded. The session is let go only once that removal lands, so a failed seal or discard leaves it open. Drafts are working space, not history.

**Sealing is an explicit user action**, never an idle timeout. Until then the work is durable, recoverable, and absent from timelines, so drafts get their own list; none is stranded invisibly.

```ts
interface DraftDocument {
  base_version_id: string | null // the version it started from; null for a new entry
  content: string
  events: AuthoringEvent[]
}

type DraftFields = Omit<VersionedFields, 'content' | 'media_refs'>

type Draft = {
  session_id: string
  started_at: string // shared by both documents' traces — one session, two documents
  updated_at: string
  write_id: string | null // the stored write this copy follows; null before the first
  entry: DraftDocument & DraftFields // the entry this session produces
} & (
  | { kind: 'new_root' }
  | { kind: 'new_related'; parent_id: string; parent: DraftDocument } // anchor mode
  | { kind: 'new_connection'; parent_id: string; target_id: string }
  | { kind: 'revision'; parent_id: string } // text mode
)
```

A draft of kind new_root, new_connection or revision seals into one entry, the entry document becoming its trace. A new_related draft seals into the related entry, plus a parent revision if anything was anchored, the parent document becoming that revision's trace. A draft's kind lets the drafts list say what each draft is attached to, and link it to the page it reopens on ([`draftLocation`](src/router/draftQuery.ts)), which reads `?draft=` back. A `DraftSnapshot` is a draft without its event logs: what the list reads and a draft row stores.

**The draft carries every versioned field**, and its values are what gets sealed: unset for a new entry, copied from the current version for a revision, so whatever the writer leaves alone saves unchanged. `media_refs` is derived when sealing, and the parent's title isn't stored, since anchor mode never changes it.

**Each document records the version it started from**, which sealing copies into the revision it writes, refused if stale ([ENTRY_MODEL.md, "Version chains"](ENTRY_MODEL.md#version-chains)). A change is measured from that version, not the current one, so a stale draft left unchanged holds no work. The parent's base version also says which anchors this session may still change, never stored as a list: `anchorsPlacedSince(base, current)` (`anchors.ts`) reads the difference between it and the parent's content on demand, so an anchor placed then undone leaves nothing to subtract, and it survives a reload, where the parent's content alone can't tell this session's anchors from sealed ones.

**A draft that could revise an entry is a claim** — a revision draft, or a new_related one whose anchors revise the parent ([`versionsRevisedBy`](src/types/draft.ts)) — and the entry offers to resume it rather than start another. It is written when the session begins, so another tab sees it before anything is typed, and kept while the session is open however empty. Abandoning it removes it only if the stored draft holds no work (`draftHoldsWork`), judged on disk because another tab may have written since. A tab closed mid-session can't be relied on to finish a delete, so that draft stays; if its entry moves on meanwhile, reopening it says so (`useDraftSession`), and a save is refused regardless.

## <a id="draft-safety"></a>Draft safety

**Words can be lost, but never silently.** Disk is authoritative: resuming reads the stored draft, and a released session is dropped from memory once flushed. Each guard keeps a loss small or shows it:

| Guard | What it prevents |
| --- | --- |
| A flush 300 ms after a change, and at once when a session is let go or a tab is left: hidden, closed, or its window blurred | A crash costing more than a fraction of a second; a window beside this one reading the draft before this one's last write |
| Every save, delete and seal names the stored write it follows (write_id, stamped by `DraftRepository` on each save), and is refused whole with a `DraftConflictError` if disk holds another or none; deleting a draft already gone is the one exception. A save appends only past the stored log | A tab writing over, deleting or sealing words it hasn't seen |
| A write that fails stays pending, and the composer says so with a way to try again; until a write lands, closing or reloading the tab asks first (`useDraftsStore.writeFailed`) | Typing held only in memory being lost to a full or broken store without the writer knowing |
| A flush, seal or discard that loses adopts the stored draft and shows this tab's title and text to copy; a discard from the drafts list rereads it and says so | A lost race going unseen |
| A tab being returned to (visibility or focus, wired in `App.vue`) reloads each open draft whose stored write_id isn't the one it last read or wrote, keeping its own unflushed title and text to copy, and closes one sealed or discarded elsewhere, saying so | A conflict at the first keystroke after another tab wrote |
| `DraftRepository.seal` removes the draft and writes its entries in one transaction, the removal first | A crash leaving a draft to be saved twice, or a refused save losing the draft |
| Sealing refuses a stale base version ("Drafts", above) | A save overwriting a newer version of the entry |

Anything read for its write_id is read after this tab's writes in progress land (`writesLanded`, `draftsStore.ts`), or a write that follows it is refused for this tab's own.

**Known limits**, both in the milliseconds while the return check reads disk: a flush starting then looks like another tab's write, so the draft reloads quietly to what that flush wrote; and anything typed before the check lands is offered to copy, as if another tab had written over it.

## Considered and rejected

- **Deciding marks while the writer types**, storing the resulting bookmarks. That froze the policy at capture time, needed state seeded across reloads and backdated deletion marks, and lost paste for any later policy. Storing signals and deriving marks removed all three.
- **One writer per draft** (Web Locks), a second tab opening it read-only with "take over here". It needs a read-only editor state, a take-over flow and a lock lifecycle, and a take-over that interrupts a write still needs the write-id check underneath.
- **Live sync between tabs** (BroadcastChannel, or Dexie's liveQuery). More machinery; liveQuery ties the draft repository to Dexie ahead of SQLite; and a frozen tab misses messages, so the return check would stay anyway.
- **updated_at as a draft's version**, in place of a write id. Two writes in one millisecond would share it, as tests' writes routinely do, and it is stamped at every change site, where one already missed it.
- **Copying the base document into the draft and its trace**, so a trace replays without the chain. It came before anything named a version. Once revisions named their base and the chain stopped branching, it duplicated an immutable row: each revision stored its predecessor whole, and each draft flush rewrote it.
- **A draft shaped like `CreateEntryInput`**, flat with nullable relation fields, so less is translated at the seal. It trades the kind union's guarantees for null checks; a related draft can't know its relation type before it's sealed; and what the seal does beyond copying, deriving anchors and media and checking what another tab may have changed, has to happen there anyway.
