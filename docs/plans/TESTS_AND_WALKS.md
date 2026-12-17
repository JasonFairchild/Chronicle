# Tests and walks

Status: not started. Step 1's PRODUCT.md review is the user's, at their pace; the rest waits for CHRONICLE_PLAN's priorities 1.2 to 1.5.

## Context

What's left of the history review (evidence in the private repo, `~/Projects/claude-workshop/retros/history-review/`), **decided with the user:** tests tied to the docs they state, mutation testing's report, and AUTHORING and ENTRY_MODEL rewritten as walks of their code. Each waits on code that CHRONICLE_PLAN's next priorities reshape, which the history review's own work didn't. Each item keeps its code from the review's list as a handle, as "the two tiers (P1)".

## What the writer sees change

Nothing.

## Decisions

- **After CHRONICLE_PLAN's priorities 1.2 to 1.5,** which reshape the code each step works on: what a walk follows, what a tier's tests cover, what mutation testing mutates. Started sooner, each is redone with that code. The PRODUCT.md review doesn't wait.
- **Wording marked _draft_ is new since the review;** the rest is the review's.
- **Not planned:** a report of text a spec asserts that belongs to another component (C5). It was the weakest proposal, and mutation testing covers the same ground.
- **Verify:** a doc or skill edit runs `npm run format:check`. A check is seen red on its planted violation, then `npm run verify`. A test is seen failing first, in both runners.

## Steps

### 1. The user's PRODUCT.md review, then the two tiers (P1)

- **The user reviews PRODUCT.md** against their vision first, at their pace. The tiers attach to the result.
- **Then the line.** A specification test states one sentence from the docs, in the doc's words, and stays true under any redesign that keeps the behaviour; everything else is a correctness test, free to change with the design. The line is [TESTING.md §1.1](/docs/TESTING.md#specification-tests), which names every sentence of PRODUCT, AUTHORING and ENTRY_MODEL; what's left is the narrow start, and that line narrowing to the specification and, once they're walks (step 3), the lines of AUTHORING and ENTRY_MODEL a test cites. Start narrow: the promises of [PRODUCT.md §2](/docs/PRODUCT.md#promises), AUTHORING's Draft safety table and ENTRY_MODEL's two invariants, with the built behaviours of [PRODUCT.md §4](/docs/PRODUCT.md#built) added once the narrow tier proves quiet. The cost of starting narrow: the coverage script below misses gaps in built behaviour until then.
- **The tag:** the title starts with what it states, as `'Draft safety: reopens what was typed after a reload'`. No helper or import, Vitest filters on it with `-t`, a script can grep it. Renumbering a doc renames its tests, which a citation by id doesn't. Rejected: a `spec()` wrapper, which adds an import to every spec using it.
- **_Draft:_ the tag is a citation,** so the doc line a test states is exact and checked: the title starts with the cited id, as `'AUTHORING.md#reopens-typed: reopens what was typed after a reload'`, and the citation check reads a test's title as well as comments. A one-line comment above the test is the fallback if titles prove awkward. The docs may then be reorganized, as rows or tables, so each behaviour is one citable line no two tests state. Where the doc has numbers, write-docs' form in code adds `(§N)`, which lengthens a title: decide whether a title drops it.
- **Consider PRODUCT.md by screen,** before the first tags tie specs to it. A section per screen, a route each once [CHRONICLE_PLAN.md §1.4.23](/docs/CHRONICLE_PLAN.md#modes-as-routes) lands, with what screens share, as the editor and its toolbar, said once in a section of its own and each screen saying only what differs. Within a screen, its parts in the writer's words, placed in the order its components lay them out, so a view's spec and the specs of the components under it each tie to one stretch of the doc rather than to lines spread across it. Not a section per component: a refactor that moves one, as it moves `RelatedEntryComposer.vue` unchanged, would then reorganize the doc with no behavior changed. Open: how fine-grained a spec's ties to the doc should be, which the first tags will show.
- **Rename PRODUCT.md, or not,** once the first tags show how it serves as the specification, to SPECIFICATION.md say. Weighed: 238 mentions in 29 files, most in plan records; a script and the citation check carry it. If taken, it's a commit of its own, since a rename beside much change may not be found as one, losing `git log --follow`.
- **The first tags,** from the review's candidate list, as it stands after the PRODUCT.md review. Draft safety's rows and ENTRY_MODEL's two invariants have no ids yet; each gets one as a test first cites it.
- **When the agent raises a tagged test:** only when a diff changes or deletes one of its assertions, once, in the plan before the change. Never when reading one or adding tests beside one.
- **What follows:**
  - "Tests are evidence" (D4), [TESTING.md §1.1](/docs/TESTING.md#specification-tests), says "is tagged" for "states a sentence".
  - **The spec coverage script (C7):** lists each doc row in the tier that no tagged test states, the citation check's reverse lookup. The check already fails an id nothing cites, so this is that pass over the tier, read from test titles. It also does what naming tests in the Draft safety table (T2) would have, so the table stays as it is.
  - FILE_SPECS.md's not-started commits (R4) are all correctness-tier work: keep, cut or reorder them, with mutation testing's report (step 2) showing which missing specs matter.
  - The deleted-assertions question (S7) needs nothing more: cr's **Lost assertions** question already asks the user's yes before any behaviour goes, specification or not.

### 2. Mutation testing's report (P2)

The spike is done, its setup, findings and how to rerun it in `docs/spikes/mutation/README.md` (ignored). **Decided with the user:** Stryker isn't added, nor run beyond a few files, until more code is cut, so this is written briefly, its detail left to the code as it stands then.

- **A periodic report, not a gate,** since each mutant reruns tests: StrykerJS's Vitest runner over the few files where a missed bug costs most, chosen then. Each survivor gets a test or a reason. The spike's two gaps in `anchorGuard.ts`, and any others, are found again by the run against that day's code, not carried here.
- **The unit project by default:** fast and the same run to run. Browser specs only for a file whose mutants only they reach, as 22 of `draftsStore.ts`'s did, and only on Vitest 5.0.4 or later, or with `fileParallelism: false`, since [vitest#11502](https://github.com/vitest-dev/vitest/issues/11502) turns earlier versions' bail into false kills. Cypress component tests stay out of its reach, Stryker having no runner for them.
- **The seven tests the review found couldn't fail:** the claim that the report would find them without anyone reading them is checked on the commit before each fix, since each is already fixed.
- **For the portfolio:** its setup and first scores go in [TESTING.md, "Coverage"](/docs/TESTING.md#coverage), and the retro skill learns to track the score per file.

### 3. AUTHORING and ENTRY_MODEL as walks of their paths

**Decided with the user,** deferred until CHRONICLE_PLAN's priorities 1.2 to 1.5 have reshaped the code they'd walk, since a walk written now would be rewritten with it. These docs hold mostly how pieces join, and a path in call order is the shape that holds joins: it names the code in the order a reader meets it, shows a stop the doc skips, and leaves what the writer sees to PRODUCT. Each paragraph is one whole idea on a path, as saving a session: mostly its stops' names in call order, linked, with a sentence before or after where a join needs one. A stop on several paths is a link in each, its facts in its doc comment. A walk isn't a specification line by line, though a line of one can still be, where a test cites it (step 1).

- **AUTHORING** follows a session: begin (base version, claim), record (signals, the recorder), flush, seal (what a draft seals into, one write), then read back when the history opens (marks, mark sets). Today it explains the trace's format first and drafts last.
- **ENTRY_MODEL** keeps what has no order, the invariants and the fields, and walks writing (the guard while editing, validation at seal) and reading (the fold: version chain, related entries, anchor resolution, connections). AUTHORING's walk is the middle of its write path.
- **Out of the walks:** each doc's Considered and rejected, and Draft safety's table, whose guards cut across every step. Merging the two docs is weighed once both are walked and lean.
- **Diagrams, open:** a sequence diagram per path, the runtime view beside ARCHITECTURE's static one. The citation check skips fenced blocks, so either a diagram names only modules, or the check reads names in some diagrams or files, where a link should live only there. Whether per-path diagrams come together as one waits until they're built.
- **Where:** in a commit of its own, apart from any move or rename, since a file reordered in the commit that moves it can lose git's rename, and with it the file's history.
- **First,** a review of both docs against the paths: how far they follow them already, and what a walk would move.

### 4. One scenario over two drivers (P3)

For the specification tier only, after step 1: a spike on `NewEntryView.flow`, written once over a Browser Mode driver and a Cypress driver. The diff between the drivers is the raw material for the runner write-up.

### 5. The resolver following `extends`, rechecked

So `Entry.content` links to the field `VersionedFields` declares. Tried and reverted, as it served three spans and write-docs' step 6 makes a field named through its type rarer. Once steps 1 and 3 have reworked the docs, count the spans naming an inherited member, and add it back if they've grown.
