# Chronicle Authoring

How a writing session is recorded, where it lives until it's saved, and how it is read back as marks and frames for the history view. The entries it seals into are [ENTRY_MODEL.md](./ENTRY_MODEL.md).

## <a id="authoring-capture"></a>Authoring capture

A session is captured as ProseMirror **steps**, not repeated documents. A step is the smallest serializable description of a change: deleting a word is one step of about 45 bytes, and formatting is captured inherently. Steps serialize to JSON, apply to produce the next document, invert, and compose into a mapping that relocates positions across documents.

<a id="snapshot-authoritative"></a>The session's end state is stored as a full snapshot and is authoritative. If a schema change ever makes old steps unreplayable, what's lost is fine-grained scrubbing for that session, never content.

**Replaying a sealed trace from its base version reproduces the entry's content exactly.** So every step the editor applies is recorded, including those a plugin appends (an autolink, the paragraph kept after a trailing heading), for [`replay.ts`](src/editor/replay.ts) to apply. A browser test in `DocumentEditor.vue`'s specs holds the exactness.

**The trace is an event log.** [`AuthoringTrace`](src/types/entry.ts) holds events in order: an edit carries one transaction's steps plus the signals read off it, and a manual event is a bookmark the writer asked for.

**Signals are stored with each edit, not re-derived** ([`ChangeSignals`](src/types/entry.ts) says why), and stored sparse (`EditEvent`). [`changeSignals`](src/editor/changeSignals.ts) reads them off a transaction.

One recorder captures every stream: in anchor mode the parent's provisional document and the related entry's prose are two [`TraceRecorder`](src/domain/traceRecorder.ts) instances. Anchor mode limits what the _editor_ can produce ([ENTRY_MODEL.md, "Revising vs relating"](ENTRY_MODEL.md#revising-vs-relating)), not how it's recorded.

A trace belongs on any typed entry, not only revisions, so a first draft is captured the same way.

## <a id="marks"></a>Marks

**Durability and marks are separate jobs.** Every event is persisted, constantly, to never lose work; marks identify the moments worth stopping at when reviewing how something was written.

**Marks are derived from the log, never stored with it.** [`deriveMarks`](src/domain/marks.ts) reads each `AuthoringMark` off it under a `MarkPolicy`, so a recorded session can be read under any policy, including one written after it.

## <a id="mark-sets"></a>Mark sets

A [`MarkSet`](src/types/markSet.ts) is one entry's session read under one policy, with a **frame** per mark. It is what the history view plays.

<a id="net-frames"></a>**A frame stores only its net change** since the previous mark ([`markFrames.ts`](src/editor/markFrames.ts)), usually one replace step, so storage is about the final document plus what was deleted along the way. Measured on a session of 31.5k events and 696 marks, frames took 191 KB against 12 MB for a document per frame, built in 111 ms and played back in 11 ms, so there are no keyframes.

A frame's changes come from its steps (`MarkFrame.changes`); comparing two versions, where no steps may exist, is `diffDocuments`' job.

A default set is built lazily ([`useMarkSetsStore.loadMarkSets`](src/stores/markSetsStore.ts)). A draft has none, since its log is still growing.

## Three stores

Entries are permanent and append-only and receive only finished entries. A session in progress can't write there without rewriting one row per keystroke or creating thousands, so it accumulates in a separate **draft** store keyed by session. Mark sets are the third store, kept apart because they're derived and deletable, which no entry is.

## <a id="drafts"></a>Drafts

The draft store is persisted through the same local-first layer as entries ("Draft safety", below). Drafts are working space, not history: a draft's snapshot is rewritten as the writer types and its event logs only grow, until the whole draft goes when it is sealed or discarded.

**Sealing is an explicit user action** ([PRODUCT.md §2.5](PRODUCT.md#deliberate-history), `useDraftsStore.sealDraft`), so a draft may wait unsealed indefinitely, and drafts get a list of their own (`useDraftsStore.loadDrafts`).

<a id="draft-seals-into"></a>A [`Draft`](src/types/draft.ts) of kind new_root, new_connection or revision seals into one entry, the entry document becoming its trace. A new_related draft, the one kind that also holds the parent's document, seals into the related entry, plus a parent revision if anything was anchored, the parent document becoming that revision's trace. Its kind is also what the drafts list reads, to say what a draft is attached to and where it reopens ([`draftLocation`](src/router/draftQuery.ts)).

**The draft carries every versioned field but the media references** (`DraftFields`), and its values are what gets sealed.

<a id="draft-base-version"></a>**Each document records the version it started from**, which sealing copies into the revision it writes, refused if stale ([ENTRY_MODEL.md, "Version chains"](ENTRY_MODEL.md#version-chains)). A change is measured from that version, not the current one, so a stale draft left unchanged holds no work. The parent's base version also says which anchors this session may still change: those placed since it ([`anchorsPlacedSince`](src/domain/anchors.ts)).

**A draft that could revise an entry is a claim** ([PRODUCT.md §4.8.6](PRODUCT.md#one-draft-per-entry)): a revision draft, or a new_related one whose anchors revise the parent ([`versionsRevisedBy`](src/types/draft.ts)). It is written as the session begins (`useDraftsStore.beginDraft`), and released when the session is let go holding no work (`useDraftsStore.abandonDraft`). A tab closed mid-session can't be relied on to finish a delete, so that draft stays, and if its entry moves on meanwhile, sealing refuses it ("Draft safety", below).

## <a id="draft-safety"></a>Draft safety

**Words can be lost, but never silently,** as close to [PRODUCT.md §2.2](PRODUCT.md#nothing-lost) as a flush interval and a browser's storage allow. Disk is authoritative: resuming reads the stored draft, and a session leaves memory only once disk has what it typed, or for a seal or discard, once the draft's removal lands, so a failure leaves it open. Each guard keeps a loss small or shows it:

| Guard | What it prevents |
| --- | --- |
| A flush at most 300 ms after a change, even through typing that never pauses, and at once when a session is let go or a tab is left: hidden, closed, or its window blurred | A crash costing more than a fraction of a second; a window beside this one reading the draft before this one's last write |
| Every save, delete and seal names the stored write it follows (write_id, stamped by `DraftRepository` on each save), and is refused whole with a `DraftConflictError` if disk holds another or none; deleting a draft already gone is the one exception. A save appends only past the stored log | A tab writing over, deleting or sealing words it hasn't seen |
| A write that fails stays pending, and the writer is told ([PRODUCT.md §4.8.4](PRODUCT.md#draft-not-saving), `useDraftsStore.writeFailed`) | Typing held only in memory being lost to a full or broken store without the writer knowing |
| A flush, seal or discard that loses adopts the stored draft and shows this tab's title and text to copy; a discard from the drafts list rereads it and says so | A lost race going unseen |
| A tab being returned to (visibility or focus, wired in `App.vue`) reloads each open draft whose stored write_id isn't the one it last read or wrote, keeping its own unflushed title and text to copy, and closes one sealed or discarded elsewhere, saying so | A conflict at the first keystroke after another tab wrote |
| `DraftRepository.seal` removes the draft and writes its entries in one transaction, the removal first | A crash leaving a draft to be saved twice, or a refused save losing the draft |
| Sealing refuses a stale base version ("Drafts", above) | A save overwriting a newer version of the entry |

Anything read for its write_id is read after this tab's writes in progress land (writesLanded, in `draftsStore.ts`), or a write that follows it is refused for this tab's own.

**Known limits**, both in the milliseconds while the return check reads disk: a flush starting then looks like another tab's write, so the draft reloads quietly to what that flush wrote; and anything typed before the check lands is offered to copy, as if another tab had written over it.

## Considered and rejected

- **Deciding marks while the writer types**, storing the resulting bookmarks. That froze the policy at capture time, needed state seeded across reloads and backdated deletion marks, and lost paste for any later policy. Storing signals and deriving marks removed all three.
- **One writer per draft** (Web Locks), a second tab opening it read-only with "take over here". It needs a read-only editor state, a take-over flow and a lock lifecycle, and a take-over that interrupts a write still needs the write-id check underneath.
- **Live sync between tabs** (BroadcastChannel, or Dexie's liveQuery). More machinery; liveQuery ties the draft repository to Dexie ahead of SQLite; and a frozen tab misses messages, so the return check would stay anyway.
- **updated_at as a draft's version**, in place of a write id. Two writes in one millisecond would share it, as tests' writes routinely do, and it is stamped at every change site, where one already missed it.
- **Copying the base document into the draft and its trace**, so a trace replays without the chain. It came before anything named a version. Once revisions named their base and the chain stopped branching, it duplicated an immutable row: each revision stored its predecessor whole, and each draft flush rewrote it.
- **A draft shaped like `CreateEntryInput`**, flat with nullable relation fields, so less is translated at the seal. It trades the kind union's guarantees for null checks; a related draft can't know its relation type before it's sealed; and what the seal does beyond copying, deriving anchors and media and checking what another tab may have changed, has to happen there anyway.
