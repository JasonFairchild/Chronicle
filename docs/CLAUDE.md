# Chronicle — Claude Code Instructions

Local-first PWA life-mapping / journaling app. First a portfolio piece showing web engineering to employers, second a personal tool — so a PWA and a TypeScript project before anything else. Each addition should show solid engineering without overcomplicating the product or the code.

Every record is one immutable `Entry`; updates, annotations, connections, and revisions are Entries too. Immutability and reconstructible history — current state or state at time T, via the repository plus the pure `reconstructEntryState` — are core features.

## Other docs, beside this one — list headings, then read the sections that cover your change

| Doc | Authority on | Read before changing |
| --- | --- | --- |
| ENTRY_MODEL.md | how entries, anchors, versions and connections are held, and why | `types/entry.ts`, src/domain/, src/repositories/ |
| AUTHORING.md | how capture, marks, mark sets and drafts work, and why | `traceRecorder.ts`, `marks.ts`, `replay.ts`, `markFrames.ts`, draft stores |
| TESTING.md | how tests are written; every file in src/ gets a spec of its own | any test, or a source file without one |
| PRODUCT.md | what the writer sees and can do today | anything user-visible |
| CHRONICLE_PLAN.md | what's next, and what's decided or imagined but not built, product and engineering together | planning or scoping work |
| ARCHITECTURE.md | the one-page diagram of layers and flow; type names by stage | adding, removing or rerouting a store, table, repository or flow; naming a shared type |

Follow a citation with `npm run cite -- '<ref>'`, which prints only what it lands on, rather than reading its file, unless you're changing that file.

## Rules

**Every rule, here or in the docs above, is a decision, and may be questioned on its merits.** The promises of [PRODUCT.md §2](PRODUCT.md#promises) and ENTRY_MODEL.md's two invariants change only when the user changes them, but how the code serves them is open like everything else. A design rule holds while its reason does, so it is written with its reason. When a rule seems to cost more than it saves, when asked whether one is needed, or when changing what its reason names, check the reason against today's code. If it no longer holds, say so and make the case; never deviate silently.

<a id="rework-to-rule"></a>**Turn rework into a rule, rarely.** When something gets redone (the user's correction, a review fix, a refactor, a test that failed for a design reason) or a doc left you guessing, flag a doc line only if it's knowledge about this project that a capable engineer wouldn't bring, and it would apply again to different work. Give the line and what it would have prevented; sharpening or cutting an existing line beats adding one. Most turns flag nothing, and you never add one yourself.

### 1. Changing code

- <a id="no-backward-compat"></a>**1.1 -** No backward compatibility until we deliberately decide it's needed — including entries in a browser's IndexedDB, which is all test data for now. Change a shape and update every call site, with no fallback for the old one. If old local data breaks, clear IndexedDB or reseed; don't migrate or tolerate it.
- <a id="smallest-backstop"></a>**1.2 -** Single-user app: make the common path work, and give a rare race the smallest backstop that holds — an existing field or constraint before new machinery.
- **1.3 -** Verify what's in scope; the hooks run the rest ([README.md, "Git hooks"](/README.md#git-hooks)).
- <a id="limits-are-decisions"></a>**1.4 -** A limit is a decision. A cap, cut-off, timeout, retry count or threshold that hides, truncates or delays something someone would notice is raised with the user before it lands, with what happens at the limit and why that number. One a doc, spec, library or platform already sets isn't new.

### <a id="comments"></a>2. Comments

- <a id="one-line-why"></a>**2.1 -** A comment is one line of non-obvious why, of at most 100 columns, for a reader at that line. Not what the code says, not what another comment in its file says, not why it changed (the commit says that), not what a checked-in doc says (cite the rule, once per file, or once per doc comment). A second line needs a reason the first can't hold. Cite nothing that won't outlive the session: no plan, chat, or "Piece N". A comment saying what breaks without a line is checked by removing that line.
- **2.2 -** Comment style says where a comment is read, once it has earned its place; many declarations need none. An editor shows a doc comment, `/** */`, on hover wherever its name is used; a `//` is read only beside its code.
  - **2.2.1 -** A doc comment goes on a named declaration at the top of a module or of a setup scope (a component's script setup, a composable, a setup store), exported or not, refs and computeds included; on any function or method; and on a member of a type, class, props or emits. It's one line when its text fits.
  - <a id="param-tags"></a>**2.2.2 -** What a doc comment says of one parameter alone, what it's for past its name and type, what it must be, or why it's there, is an `@param name …`, without TSDoc's hyphen, which TypeScript shows as text. Signature help shows it beside the summary as that argument is typed, and the parameter's own hover shows it with nothing else, so it reads alone. A summary keeps naming the parameters it's about, and no `@param` is required.
  - **2.2.3 -** Everything else is `//`: a file's header, a comment inside any other function body, and one covering several declarations. A short comment on one statement trails it, moved above only if it won't fit.
- <a id="file-header"></a>**2.3 -** A file's header opens it, above its imports, and is the one home for what's true of the file as a whole: its role, what it owns or leaves to another file, why it stands apart, a constraint it lives under. A file gets one when someone opening it would ask what its name and folder don't answer, unless one export carries the file, whose `/** */` holds it instead, read wherever that export is used; that export is named after the file (as is, capitalized, or after `use`), which is how the citation hover finds it. A spec rarely needs one, its subject being in its name.
- <a id="backticks"></a>**2.4 -** In comments and docs alike, a name in this repo is backticked where it links, since the citation hover links a backticked name and a doc comment's hover sets it as code. A literal that isn't code, as an example label ("D1.2"), is quoted instead.

### 3. Where code goes

- <a id="top-down"></a>**3.1 -** Files read top-down. What a module exports, and a component's, store's or composable's actions, go where their topic puts them; in a component, store or composable, that's setup first, then actions in the order they're used, teardown last unless it sits beside the setup it undoes, and a `return` lists state, then actions, in file order. Every other function is a helper: it goes above its first caller, with no function between them but that caller's other helpers, in the order the caller first names them, so a file reads in the order its code runs. `helperOrder.ts` holds this, except for class methods called through `this`. A store's or composable's helper that reads none of its state goes at module level, above it, so everything inside depends on that state.
- **3.2 -** Types live by who uses them. Shapes that are stored or cross layers go in src/types/; a module's own inputs, outputs and errors live beside it.

### 4. UI

- **4.1 -** Semantics first. Native elements before ARIA; reach for a role or aria-* only where no element does the job (the editor's contenteditable body is the standing example).
- **4.2 -** Disable a control only while its action is in flight, or while it has nothing to act on and its state says so itself, as Undo with no history. Otherwise leave it enabled and say why it can't proceed.

## Landmarks

- <a id="editor-commands"></a>src/editor/ — schema and the guarded, anchor-aware document commands live only in `extensions.ts`, `anchorIndex.ts`, `anchorCommands.ts` and `anchorGuard.ts`; a second definition or a hand-rolled transaction silently breaks "no related entry is destructive" or anchor-mode exclusivity. A component holding an `Editor` to mount it or drive TipTap UI (`DocumentEditor.vue`, `AnchorMenu.vue`) is fine.
- <a id="composition-root"></a>`repositories/index.ts` — the composition root, reached only from stores and `useMedia` (lint holds this); what it composes is [README.md, "Storage sits behind four repository interfaces"](/README.md#repository-interfaces).
