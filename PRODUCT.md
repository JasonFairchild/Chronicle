# Chronicle — Product Behavior

What Chronicle does today, as the writer sees it: the answer to "what should happen when I do this?", and what a specification test states, in the app's own terms and code names wherever they're shortest. How each behavior is held, and why, is [ENTRY_MODEL.md](./ENTRY_MODEL.md)'s and [AUTHORING.md](./AUTHORING.md)'s; what's decided or imagined but not built, and the order work happens in, is [CHRONICLE_PLAN.md](./CHRONICLE_PLAN.md).

---

## 1. What Chronicle is

A private notebook for one person's life: things that happened, things you thought about them, and the way those things connect. It runs entirely on your own device, works with no internet connection, needs no account, and never sends your writing anywhere.

Its distinguishing idea is that **nothing you write is ever overwritten**. Correcting an entry adds a new version rather than replacing the old one; commenting on a passage leaves the passage intact.

## <a id="promises"></a>2. Promises the product makes

A change that breaks one of these is a bug even if nothing else complains.

- **2.1 -** **It works offline.** Everything is on the device, by design and not as a default: no account, no server, no cloud. Nothing waits on a network.
- <a id="nothing-lost"></a>**2.2 -** **Nothing you typed is lost.** Writing is saved continuously and survives a crash, a closed laptop, or a reload.
- **2.3 -** **Nothing fundamental is destroyed by a later action.** Edits, related entries, and corrections add; they never erase. Discarding an unsaved draft is the only thing that disappears, and it was never history.
- **2.4 -** **You can always see how something got to be the way it is.**
- <a id="deliberate-history"></a>**2.5 -** **Nothing enters your history unless you put it there.** Saving is always a deliberate act.
- **2.6 -** **It should be readable in the dark.** No part of the design may make a dark theme impossible.

## 3. Vocabulary

| Word | Means |
| --- | --- |
| **Entry** | One record. Everything in Chronicle is one — a journal entry, one about it, a link between two. |
| **Timeline** | The list of entries, newest first. |
| **Related entry** | An entry about another, as a whole or about passages in it: an annotation or an update. |
| **Annotation** | A related entry about an entry, or about one passage in it. Claims nothing changed. |
| **Update** | A related entry that strikes wording or proposes different wording. Same shape as an annotation. |
| **Connection** | A link from one entry to another, with your explanation of why they relate. Directional. |
| **Revision** | A new version of an entry's own text. The previous version stays. |
| **Draft** | Writing in progress. Saved as you type, invisible to the timeline until you save it. |
| **Passage** | Text you selected inside an entry, which a related entry can be attached to. |

Two words are deliberately absent from the interface: "delete", in the sense of erasing history, and "edit", in the sense of replacing what was there.

---

## <a id="built"></a>4. Behavior today

### <a id="new-entry"></a>4.1 Writing a new entry

- **4.1.1 -** The app opens on the **New entry** page, ready to write. No "new entry" step first.
- **4.1.2 -** A title field sits above the toolbar: one line, plain text, no formatting. Enter moves into the body; Tab reaches the toolbar first, which is one Tab stop, with the arrow keys moving within it. **A title is optional** — much journal writing has no name worth giving, and a required field produces "Tuesday". Where only one line can be shown, an entry is named by its title, else its opening words. Related entries (§4.4) get the same optional field.
- **4.1.3 -** Optional details sit below the writing area, never collapsed, everywhere an entry is written, revising included. Each date is a day plus a free line for the time ("morning", "3:30 pm"), the way a paper journal says it. Two groups:
  - **When and where:** when the thing **happened**, and **where**.
  - **Written before, somewhere else:** when it was **originally written**, and what it was **written in** ("paper journal"), with a note ("blue Moleskine, 2014–2016").
- **4.1.4 -** The toolbar offers undo/redo, two heading levels, bold, italic, underline, strikethrough, bulleted and numbered lists, quotes, links, clear formatting, and adding an image. All of it works from the keyboard too, including markdown shortcuts such as `## ` and `- `.
- **4.1.5 -** **Bookmark this moment**, on the line saying the draft is saved as you write, marks where the writing stands, for the history view ([CHRONICLE_PLAN.md §3](CHRONICLE_PLAN.md#history-scrubber)) to stop at, wherever the caret is. Beside it, "Bookmarked at 3:41 PM" stays until the next one; nothing else shows a bookmark until that view exists. It belongs to the draft rather than the formatting, so it isn't in the toolbar.
- **4.1.6 -** Strikethrough here is ordinary formatting, like bold. A strike delivered by a related entry ([PRODUCT.md §4.4](PRODUCT.md#writing-related)) is a different gesture with its own presentation ([CHRONICLE_PLAN.md §M4](CHRONICLE_PLAN.md#unmistakable-anchors)).
- **4.1.7 -** **Everything typed is saved as a draft continuously**, within a fraction of a second.
- **4.1.8 -** Nothing appears on the timeline until **Save entry** is pressed. No autosave into history, no idle timeout.
- **4.1.9 -** Saving opens the new entry's own page (§4.3). **Discard** empties the page instead, throwing the draft away.
- **4.1.10 -** An entry needs a body, words or an image; a title alone can't be saved. Save stays pressable and says why, rather than greying out. A title typed on its own is still kept as a draft.

### <a id="timeline"></a>4.2 The timeline

- **4.2.1 -** Top-level entries, newest first, each as a card with its creation date, a preview, and its title if it has one (no stand-in label otherwise). A card also shows when the thing happened or was originally written, if given, and how many times the entry has been revised, if it has been.
- **4.2.2 -** Clicking a card opens that entry.
- **4.2.3 -** Related entries, connections, and revisions are not separate cards; they belong to their entry.
- **4.2.4 -** It has no writing area; entries are written on the New entry page (§4.1).

### <a id="reading-entry"></a>4.3 Reading an entry

- **4.3.1 -** Shows the title, the creation date, and the current text (the latest version), with whichever details were given (§4.1) below it, as when writing. An untitled entry is headed by the day it was written, set as a dateline ("Wed, Oct 7, 2026") rather than a title. The text is for reading: no editing controls appear until Revise. While a related entry or a revision is being written (§4.4, §4.5), the task heads the page instead, so the title is never shown twice.
- **4.3.2 -** A revised entry says which version you're looking at and how many exist.
- **4.3.3 -** Attached images appear where they were placed.
- **4.3.4 -** Related entries and connections attached to it are listed beneath, each showing what part of the entry it points at. Immediate ones are shown; deeper ones are indicated, not expanded.
- **4.3.5 -** A related entry's or connection's own page has a breadcrumb back to what it's attached to.

### <a id="writing-related"></a>4.4 Writing a related entry

- **4.4.1 -** An entry offers **Create related entry** and **Revise entry**: one way to say something about an entry, whether or not it points at a passage.
- **4.4.2 -** Creating a related entry opens two columns under the heading "Create related entry": the entry being written about on the left, headed as its own page heads it (its title or dateline, then its creation time and version), with how to mark it below its text; the new entry (with the same optional title and details as §4.1) on the right.
- **4.4.3 -** On the left, select a passage and a small menu offers **Highlight** or **Strike** (Ctrl+Alt+H / Ctrl+Alt+S); or place the cursor and type to propose wording right where it would go. Nothing else can change the entry's text from here.
- **4.4.4 -** Marking is optional. A related entry that marks nothing is about the entry as a whole, and the entry is not revised at all.
- **4.4.5 -** Wording attaches to a highlight or a strike alike, renders inline right after its passage, and reads as proposed from its colored underline, as track changes marks an insertion. It reads as part of the entry's text, so the entry's preview includes it. The underline runs under spaces, so wording that's only a space still shows; spacing around wording is whatever the author typed.
- <a id="related-entry-save"></a>**4.4.6 -** Saving anchors the passages and the related entry together in one action. The entry gains the anchors and nothing else, as a new version counted like any revision; its previous version stays as it stood. Saving opens the related entry's own page, whose breadcrumb leads back.
- **4.4.7 -** Annotation or update follows from what was marked, never asked: striking or proposing wording is an **update**; highlighting only, or marking nothing, is an **annotation**.
- **4.4.8 -** Related entries can themselves be annotated, to any depth.
- **4.4.9 -** Highlight or Strike leaves the cursor right after the passage, beside a greyed "Add wording…" placeholder. Typing there is its wording, typed into the entry like any text and outlined while the cursor is in it. Backspace, undo and paste work as in prose; a paste arrives as one line, and dropped text is ignored. There's nothing to accept: click or arrow away and the wording stays.
- **4.4.10 -** **Undo** and **Redo** sit above the entry on the left, where they are when writing, and take back or restore anchors and wording as Ctrl+Z does.
- **4.4.11 -** An anchor placed earlier in the same, still-open session can be returned to: clicking its passage puts the cursor at the end of its wording, and clicking the wording puts it where clicked. With the cursor there, the menu shows its kind pressed, switches highlight/strike (the same shortcuts), and removes it, wording and all. Wording with no passage offers only removing.
- <a id="anchors-exclusive"></a>**4.4.12 -** **Anchors are exclusive.** Highlight or Strike over a selection touching an existing anchor, its passage or its wording, even partly, returns to that anchor if this session placed it, and does nothing if an earlier related entry did. Once saved, an anchor is fixed; pointing differently at the same passage means writing another related entry. Resizing an anchor isn't offered; remove and recreate it.
- **4.4.13 -** Highlight color is a display setting: today one scheme, by anchor kind.

### <a id="revising-entry"></a>4.5 Revising an entry

- **4.5.1 -** **Revise entry** opens the entry's current text and title for editing, as a draft, under the heading "Revise entry"; the title shows only in its field. The entry is untouched until the revision is saved, and discarding leaves no trace.
- **4.5.2 -** Saving appends a new version; the old one stays and the version count goes up. Images are kept.
- **4.5.3 -** Renaming, or clearing the title, is an ordinary revision; old names stay with their versions. So is a change of formatting alone, such as bolding a passage.
- <a id="anchored-text-locked"></a>**4.5.4 -** **Anchored text is locked.** Existing anchors show while you edit, but the text under one, its wording, its kind, and their formatting, inline or block (bold, a heading or list over its paragraph), can't change. Deleting an anchor whole is refused too; typing against its outer edges is still fine, and Clear formatting leaves anchors alone, since an anchor isn't formatting. A refused edit silently does nothing. An anchor is removed only by deliberately revising the related entry that placed it ([CHRONICLE_PLAN.md §1.4.18](CHRONICLE_PLAN.md#one-way-to-remove)), so it never goes missing by accident. The lock exists to enforce that order, so history only moves forward, not to make removing an anchor hard.
- **4.5.5 -** Until revising a related entry exists, a saved anchor can't be removed at all, which is acceptable while nobody relies on the app.

### <a id="connections"></a>4.6 Connections

- **4.6.1 -** **Add connection** opens a full screen with the same tools as any entry (title, details, rich text) plus a choice of which entry it points to. A connection is an entry that also names a destination. Saving opens the connection's own page.
- **4.6.2 -** It has no separate label for how two entries relate: its title is its name on both ends, and like any title it is optional — untitled, it's named by its opening words.
- **4.6.3 -** It is visible from both ends, marked outgoing or incoming, and can be annotated and revised like any entry. Its related entries belong to the connection, not to either end.

### <a id="images"></a>4.7 Images

- **4.7.1 -** Images can be added while writing and appear inline. They are stored on the device and display offline. A failed attachment says so.

### <a id="drafts"></a>4.8 Drafts

- **4.8.1 -** A **Drafts** page lists every unfinished session, so nothing is stranded invisibly.
- **4.8.2 -** Each draft says what it would become — a new entry, a related entry on a named entry, or a revision of a named entry — with when it was last touched and a preview. It never says annotation or update, since an unsaved draft hasn't settled that (§4.4).
- **4.8.3 -** A draft resumes where it left off, on the page it was started from, exactly as it would from there. It's saved or discarded on that page, or discarded from the list. Saving opens the entry it became, or for a revision, the entry it revised. Drafts never appear on the timeline.
- <a id="draft-not-saving"></a>**4.8.4 -** **A draft that isn't saving says so**, in place of the line saying it's saved, with **Try again**. Until a save lands, what's written is only in that tab, so closing or reloading it asks first. It steers the writer to reopen the draft rather than start over, which would lose its writing history.
- **4.8.5 -** A draft that can't be reopened (its start time won't parse) says so wherever it's resumed, and shows everything in it read-only, formatting and anchors intact, to copy before it's discarded.
- <a id="one-draft-per-entry"></a>**4.8.6 -** **One outstanding draft per entry, so versions never branch.** Opening a revision or a related entry (whose anchors revise the parent) starts a draft on that entry at once, and until it's saved or discarded the entry offers **Resume draft** in place of Revise and Create related entry, in every tab. Only one change to an entry can be in progress, the price of a history with nothing to merge. Leaving the draft without changing anything removes it; one open when its tab closes stays on the Drafts page. If the version a draft started from has been replaced anyway (only two tabs starting at the same moment get past the block), it says so once opened, or when saving a change is refused. A revision then shows read-only, as one that can't be reopened does. A related entry can still be saved with nothing marked. Either way the draft stays until it's discarded, unless nothing in it was changed.
- **4.8.7 -** **Two tabs never diverge.** Leaving a tab saves its draft at once. Returning to a tab first loads any newer version of its draft, closes one saved or discarded elsewhere and says so, and shows the entry's latest version, so nothing is revised from a stale one. If two tabs save at once, the first wins and the other shows its own text to copy.

### 4.9 Keeping it on this device

- **4.9.1 -** At startup Chronicle asks the browser to keep its storage through the browser's own clean-ups when space runs low. If the browser declines, a quiet, dismissible line says so and suggests installing Chronicle, which usually earns it. Nothing in the browser protects against clearing the site's data; only a backup outside it can ([CHRONICLE_PLAN.md §D5](CHRONICLE_PLAN.md#in-and-out)).

### <a id="writing-history"></a>4.10 How writing is remembered — Invisible for now

While you write, Chronicle records how the text came to be, not only the result. Each change carries signals: a pause, a paste (a drop doesn't count), an image, a finished sentence. Which of those add up to a bookmark worth returning to is decided later, not while you write, so bookmarking can be retuned at any point and reach back over everything already written. Nothing displays it yet; it is what the history view ([CHRONICLE_PLAN.md §3](CHRONICLE_PLAN.md#history-scrubber)) plays.
