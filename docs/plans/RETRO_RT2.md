# Retro rt2's changes

Status: next, step 3. Manual checks: steps 3 and 4's Stop hooks, each in one live turn.

## Context

rt2, the retro skill's first run, read the sessions of Nov 12 to Dec 14 for where the user's pushback moved the work, focused on the rule files, the skills and the retro itself. Its evidence is `docs/retros/rt2/README.md` (ignored); its episodes are cited as E3-2, in `docs/retros/rt2/episodes-b3.md`. Ids here are rt2's own, as C1; another run's is named with its run. What it found:

- **Lessons a check or hook holds didn't come back.** knip, the sealed-anchor table, the import lints, skillHook and rmHook all held.
- **The comment listing came back most:** seven times in six batches, each cut by the user reading code. It lists and never fails.
- **Prose lines broke within days of landing,** nine times, nearly always caught by the user.
- **cr's fresh agent was the largest gain:** first find in 10 episodes against rt1's 2. Its misses came from what cr handed it.
- **The user still finds 82% of problems first** (rt1: 87%).

Its items for the retro skill, its brief and the extractor (S7 to S10, S12, S13) landed with the skill. S14, a parser telling a shell write from a mention, was tried and dropped, **decided with the user:** it took 24 lines to cut 33 entries to 25. T1, `marks.test.ts`'s timings, was dropped, **decided with the user:** CHRONICLE_PLAN's priority 1.5 may remove the mark-set code it tests.

## What the writer sees change

Nothing.

## Decisions

- **Where the form is countable, a hook rather than a line.** Every lesson moved into a hook held; the same lesson as a line broke within days. Judgment stays where no hook reaches: which section an item belongs in, whether a kept comment's second line earns its place.
- **A hook lives with the rules it holds.** The comment hook is the repo's, beside its other hooks, as CLAUDE.md holds the comment rules. The reply-form hook is in `~/.claude/scripts/`, beside `turn-snapshot.mjs`, as the private instructions hold the reply's form.
- **No fourth wording where a line already broke three times.** The comment rules were broken by the same sentences in E3-3, E6-13 and E8-3, so they get a hook.
- **A hook that blocks does so once per turn.** When its input's `stop_hook_active` is set, it passes, so a reply it can't fix doesn't loop. A limit ([CLAUDE.md §1.4](/docs/CLAUDE.md#limits-are-decisions)): past it, a reply with a fault reaches the user as it does today. Measured Dec 14: a hook reading the largest transcript, 10.5 MB, takes about 120 ms, 85 of them Node starting; a block costs a second reply.
- **Rejected: moving `turn-snapshot.mjs` into the repo.** E10-4's test, that a clone runs it and it shows the work, fails: the handover form is the user's, not the project's.

## Steps

### 1. Retire HISTORY_REVIEW.md

- Delete it; CHRONICLE_PLAN's priority 1.1 links this plan alone.
- Each id it was the last to cite goes, unless this plan cites it. With it moved out on Dec 14, `npm run citations` named nine, before this plan was written: `write-path`, `next`, `revising-related`, `decided`, `maybes`, `end-to-end`, `comment-style`, `revising-entry` and `expected-not-imported`. Each is reviewed as it goes, as write-docs' step 3 asks.
- **Verify:** `npm run citations` and `npm run format:check`.

### 2. Bash edits meet the hooks Edit and Write meet (C4, C5)

Both hooks match Edit and Write alone, so an edit made with `sed -i`, a heredoc or a script passes them. **Decided with the user**, after rt2, to try both.

- **C4.** **Needed.** A PreToolUse hook on Bash, `~/.claude/scripts/bashEditHook.mjs`, registered in `~/.claude/settings.json`. It denies a command that writes a private file, and its reason says to use Edit or Write. The private files are `docs/CLAUDE.personal.md`, the memory folder, and in `~/.claude/` the scripts, `settings.json` and `CLAUDE.md`.
  - **Why these files:** git can't show or undo a change to them, and an Edit gives what a Bash edit doesn't:
    - a before-copy for `turn-snapshot.mjs`'s `keep` to diff;
    - the exact before and after for the retro's `readSession`, which gets only the raw command from Bash;
    - a refusal where the old text is missing or repeated, where `sed -i` reports success having matched nothing;
    - text no shell has quoted, which lost backslashes five times in one session;
    - Claude Code's rewind, which by its documentation, untested here, doesn't restore a Bash edit.
  - **Rejected: copying the private files at each turn's start.** It would show a change whichever tool made it, but gives only the first of those five, and copies on every prompt whether or not one changes.
  - **It matches the file written, not a mention:** a redirect's, `tee`'s or `cp`'s target, the file `sed -i` edits, or one named in an inline script that calls a write, with a `cd` before it followed. A plain text match caught 86 of the 4,204 Bash commands since Nov 12, many of them only running `turn-snapshot.mjs size` beside another write.
  - **`rm` and `mv` pass,** as Edit and Write can't do either, and step 11 moves memories to the trash.
  - **Rejected: denying every Bash edit.** 318 of those commands ran a formatter and 68 edited several files with `sed`; git shows the diff of those.
  - **Accepted:** a script saved to a file and then run is not seen. Nor is a `*.md` glob that takes in a private file, or a command behind a shell keyword, as in a loop or an `if`; no past command wrote a private file either way.
  - **Rejected: sharing `rmGuard.ts`'s `simpleCommands`.** It drops redirect targets and heredoc bodies, the two things this needs, and a private hook that runs in every project would lean on one repo.
- **C5.** **Rare.** `skillHook.ts` is registered on Bash too, and reads the command: one that writes a checked-in `.md` or a spec gets the reminder an Edit would. A text match is enough, as a false one costs a line of context and nothing is denied.
- **Verify:** fed on stdin. C4 denies `sed -i` on the private instructions, the same after a `cd docs`, a `>>` to `MEMORY.md`, and a heredoc script calling `writeFileSync` on a memory. It passes `node ~/.claude/scripts/turn-snapshot.mjs size >/dev/null`, a `cp` of the private instructions to the scratchpad, a memory's `mv` to the trash, and `sed -i` on the repo's `.claude/settings.json`. C5 reminds on `sed -i` of `docs/TESTING.md` with the skill not loaded, and is silent once it is, and on an ignored `.md`.

### 3. Comments past one line, held at the turn's end (C1), and turns counted without agent reports (C3)

- **C1.** **Needed.**
  - A Stop hook, `scripts/hooks/commentHook.ts`, registered in `.claude/settings.json`. At a turn's end it lists each comment the turn added or changed that runs past one line, has a line past 100 columns (108 where a citation ends it), or leaves three words or fewer alone on its last line, and blocks with the list. Silent when there are none.
  - The block's reason is also the instruction, read only when it applies: cut each to a line, or keep it and name it, with its reason, in the reply's P; shorten a comment whose last line dangles until that line goes, rather than rewrap it; and, for each one listed, cut what a nearby comment or a doc already says, and any mention of this session, by [CLAUDE.md §2.1](/docs/CLAUDE.md#one-line-why).
  - **Decision, with the user:** at each turn's end rather than in cr, to try. A comment's reason is clearest in the turn that wrote it, and a later turn's change to it is checked again while one left alone isn't, so churn across a session costs nothing. The user sees only what's kept.
  - **Decision:** the hook keeps its own start tree, written at UserPromptSubmit through a private index as `turn-snapshot.mjs` does, so the repo doesn't lean on a private script.
  - `listComments.ts` takes `--since <tree>`, defaulting to `HEAD` as now. cr passes what it reviews, which fixes E4-17's listing of more than cr's scope.
  - Retires cr Q11's sentences on marked comments, and the `comment-columns` memory (M10). Q11 keeps what one turn can't see: a comment repeating one from another turn, and one whose code changed while it didn't (S16).
  - **Evidence:** E8-3 shows it best: comments written by habit, one of them after cr had passed the listing, cut by the user. Also E3-3, E4-17, E5-3, E6-13, E9-15, E10-6.
  - **Unchecked:** whether diffing against a `write-tree` hash needs more than swapping `HEAD` in `listComments.ts`'s one `git diff` call.
- **C3.** **Rare.** `turn-snapshot.mjs`'s turn counter skips a prompt that opens `<agent-message`, as `permissionTimeoutHook.ts` does. **Evidence:** E10-5: a background agent's report counted as a turn.
- **Verify:** planted, in an untracked file git doesn't ignore, removed after: a turn adding a three-line `//`, a two-line `/** */`, a one-line `//`, a one-line `//` of 110 columns, and one of 106 ending in a citation. The hook blocks naming the first two and the fourth, and passes with `stop_hook_active` set. `npm run comments` with no argument lists what it lists today. A background agent's report between two prompts leaves the turns consecutive. **Manual check:** one live turn that adds a two-line comment: a pass is the reply coming back with it cut, or kept and named in P; a fail is the reply reaching the user with it unnamed.

### 4. A Stop hook for the reply's form (C2)

- **C2.** **Needed.**
  - New `~/.claude/scripts/replyFormHook.mjs`, registered as a Stop hook in `~/.claude/settings.json`. It reads the turn's last reply from the transcript and blocks it, with every fault in its reason, when:
    - it doesn't open with "Turn N";
    - a section heading's letter is out of the order Q, U, W, S, then a `---` line, then P, R, O, or repeats;
    - a top-level bullet under a section doesn't open with a bold label starting with that section's letter;
    - a line outside a fenced block starts an ordered list ("1." or "1)").
  - **Evidence:** E9-11 shows it best: the outline's layout lived in a memory a compaction dropped, and drifted twice. Also E1-8, E4-15, E5-13, E7-8, E7-13, E7-14, E8-1, E10-8, E10-9, E10-11.
  - **Unchecked:** whether the VS Code panel honours a Stop hook's block; the manual check shows it.
- **Verify:** fed on stdin, planted transcripts: a reply with an unlabelled U bullet, a "1." line, W before U and no "Turn" line is blocked with four faults named; the same reply fixed passes; a "1." inside a fence passes; any reply passes with `stop_hook_active` set. **Manual check:** one live turn whose reply has a bare U bullet: a pass is the reply coming back fixed in the same turn; a fail is it reaching the user as written.

### 5. The private instructions, `docs/CLAUDE.personal.md` (D1, D2, M2)

Read every turn.

- **D1.** **Needed.** Replace "State a behavior, a size or a saving only after running or counting it; otherwise say it's unchecked." with:
  > State a behavior, a size, a cost or a saving only after running or counting it in a way that could have shown it wrong; otherwise say it's unchecked, and recommend nothing that rests on it. When a design turns on one unknown, probe that alone first.
  - **Evidence:** E9-12 shows it best: a plan step put an unmeasured premise in, and the refactor built on it came in 27 lines larger than the code it unified. Also E7-23, E7-24, E8-5, E9-16, E10-16.
- **D2.** **Rare.** A bullet under "Handing over work":
  > Where commits fall is mine: don't offer to split work into commits, or to commit part of it apart.
  - **Evidence:** E4-16: separate commits offered twice in a session and declined twice. Also E1-6, E2-3, E9-14.
- **M2.** **Rare.** The `no-python` memory goes, with no line in its place: a reach for Python fails on its first call, and costs only that call. **Evidence:** E6-16, once in the range, before the memory existed.
- **Verify:** read it whole; the next turn's reply holds the new lines.

### 6. cr, `.claude/skills/cr/SKILL.md` (S1 to S4, S11, S15, S16)

All read when cr runs. Questions are numbered here as they stand before S16.

- **S1.** **Needed.** Replace "The commit is everything uncommitted, `git diff HEAD` plus untracked files, unless the user says otherwise." with:
  > The review covers everything the work changed, unless the user says otherwise: `git diff HEAD`, untracked files, and any file outside git it wrote, as the private instructions or a script in `~/.claude/`. The commit is what git holds of it.
  - **Evidence:** E10-7: the review skipped as "a doc edit" while the session's real work sat in a git-excluded file.
- **S2.** **Rare.** After that sentence:
  > Run it in the session that did the work; only step 2 goes to an agent.
  - **Evidence:** E3-17: cr handed whole to a subagent, so both reviews were cold.
- **S3.** **Needed.** In step 2, replace "unless the change is mechanical (a rename, a call-site swap, a doc edit that leaves every rule and decision as it was)" with:
  > unless the change is mechanical: a rename, a move or a call-site swap. A doc edit gets the agent, since a cut can leave a sentence false.
  - **Evidence:** E7-6: doc cuts reported done with every check passing; a fresh agent found 19 places left unclear or wrong, five false against the code. Also E8-15, E10-7.
- **S4.** **Needed.** Replace step 4 with:
  > **If this commit is part of a plan**, rewrite its Status as write-plan says, to read true once this commit lands, adding any idea this session deferred or question it left open; or `done YYYY-MM-DD` if it finishes the plan.
  - **Evidence:** E6-4: the plan's Status had grown into its history. Also E7-4; E2-18, E3-15, E5-8 (an idea deferred in chat and lost).
- **S11.** **Rare.** In Q2, replace "(a second tab writing in between, a write landing mid-await, an empty or missing row)" with "(debug step 2 lists what has bitten here)". "An empty or missing row" moves into debug's list (step 10).
- **S15.** **Rare.** Step 5, the size line, goes: the turn footer's total row is the same count for the commit cr reviews by default (7 files, +903 −2 in both on Dec 14).
- **S16.** **Needed.** Every question is still answered, but an answer is reported by what it holds, not by its number, **decided with the user**.
  - Q1 folds into Q6, as both ask what the diff holds that it needn't.
  - Q10 asks only about docs. Its names and comments join Q11, which asks whether a name or comment went stale, repeats another, or cites what won't outlive the session.
  - In step 3, "'Nothing' is an answer. A question whose premise the diff lacks (no comment added, no guard touched) is skipped, and the skipped numbers go in one closing line." becomes:
    > Report an answer by what it holds, in three groups, each in the questions' order:
    >
    > - **Worth reading,** in full: it needs the user's decision, it changed or threatens what the app does or how the code is shaped, or it would surprise someone who followed the session.
    > - **Routine,** a line each: what you checked or fixed on your own judgment, as a stale comment or doc line.
    > - **Nothing,** in one closing line of numbers and topics, as where the diff adds no comment or touches no guard.
    >
    > When unsure, take the lower group, but a behaviour a spec no longer checks is always worth reading.
  - **Evidence:** the user, reading cr's reports through the range: Q1 restates the session's own reasons, Q1 and Q6 aim alike, and a question's number doesn't say whether its answer matters.
- **Verify:** read the skill whole; the next cr run shows S1's scope in its step 1 line.

### 7. CLAUDE.md, `docs/CLAUDE.md` (D3, D4)

Read every turn.

- **D3.** **Needed.** Append to §1.1, and the `standardize-over-tolerate` memory goes (M1):
  > Likewise where the repo is inconsistent: make it consistent once, offering the move with its counts, rather than write code or a rule that reads every variant. One-time churn, in tests or a diff's size, never decides a design.
  - **Evidence:** E6-9: a new check set beside the function that holds the others, to spare 26 tests; the user had it folded in. Also E4-18, E5-1, E9-8.
- **D4.** **Rare.** The table's TESTING.md row becomes `| TESTING.md | how tests are written | any test, or a source file without a spec |`. [TESTING.md §3](/docs/TESTING.md#proven-once) holds spec-per-file, in its first rule.
- **Verify:** `npm run citations` and `npm run format:check`.

### 8. write-docs, `.claude/skills/write-docs/SKILL.md` (D5, D6)

Read with the skill, before editing a doc.

- **D5.** **Rare.** In rule 1, "lives in its doc comment" becomes "lives in its doc comment, at the comment rules' length (CLAUDE.md#one-line-why (§2.1))".
  - **Evidence:** E6-13: comments grown by moving a doc's fact into them, trimmed by the user. Also E9-2.
- **D6.** **Rare.** Rule 1 gains, before "State each fact once":
  > To choose a fact's home, first lay every statement of it side by side.
  - **Evidence:** E8-16: one home found only once every statement was set side by side. Also E9-1, E10-2.
- **Verify:** `npm run citations`, `npm run format:check`.

### 9. write-plan, `.claude/skills/write-plan/SKILL.md` (S6)

- **S6** (read with the skill). **Needed.** In step 4's Steps bullet, "plus a manual check, where only the running app can show it: what to do and what to see." becomes:
  > plus a manual check, where only the running app can show it: what to do, and what a pass and a fail each look like. The agent runs every part a script can reach, and leaves the user only what needs eyes.
  - **Evidence:** E5-21: the manual check deferred twice, then scripted at the user's push. Also E4-9, E5-9, E8-6, E9-10.
- **Verify:** `npm run format:check`.

### 10. debug, `.claude/skills/debug/SKILL.md` (S5)

- **S5** (read with the skill; its description is read every turn). **Needed.**
  - The description's list becomes "a failing or flaky test, a hang, wrong behavior in the app, or an error".
  - Step 2 gains, after "Rule out what has bitten here before": "an empty or missing row" in its list (from S11), and:
    > Where the fault looks like a library's, search its tracker (`gh search issues`) before probing it.
  - **Evidence:** E10-1: the Vitest bug was already reported, and the tracker was searched last. Also E4-14, E6-11, E8-13.
- **Verify:** `npm run format:check`.

### 11. Memory, and ARCHITECTURE.md's header (M1, M3 to M12)

Each memory is read only when recalled, and its index line every turn. Each item is **rare**. A memory that goes moves to `docs/spikes/trash/`.

- **M1** `standardize-over-tolerate` goes, with D3; its index line too.
- **M3** `user-background` drops its "Learning goal" paragraph and that paragraph's **Why:** line; "learning goal" leaves its description, and "learning to judge and name architecture" its index line. The private instructions' first bullet holds it.
- **M4** `data-durability-concern` keeps only the stance: no real use until data survives a browser clear, and backup or export is the gate. Why SQLite doesn't fix it is CHRONICLE_PLAN's SQLite entry; its link to the missing `chronicle-project` goes.
- **M5** `architecture-diagram` goes, with its index line. Its one rule found in no doc, "never omit a true edge for layout's sake", goes into ARCHITECTURE.md's header, **decided with the user**; write-docs step 9 and that header hold the rest.
- **M6** `spike-results-location` drops "The run-app skill says the same for drive flows."
- **M7** `codebase-size` goes, with its index line: `npm run stats` counts the repo at any commit or date, the same way each time, its own one snapshot included (`5a01e11`).
- **M8** `prompt-friendly-commands` drops ": it stages, and the user stages only when they ask".
- **M9** `reload-stalls`: its description and index line give Dec 8's finding (the Claude window restored hidden; Ctrl+Alt+R reloads), and the body cuts "So the trigger is a long gap… not reloading" and the hedge "a keybinding for Reload Window", which the body later says is bound. Its pointer to HISTORY_REVIEW.md's 9f, for a worker thread for the hover, gives that step's finding instead, taken from git if step 1 has landed. **Evidence:** E8-13.
- **M12** `plan-means-chronicle-plan` names RETRO_RT2.md as its example in place of HISTORY_REVIEW.md.
- **M10** `comment-columns` goes, with C1, which holds its width and its dangling words.
- **M11** `link-table-script` goes, with its index line: `npm run stats` gives the same breakdown, and its script stopped running when the resolver's exports changed.
- **Verify:** `MEMORY.md` lists every memory file and no other; `npm run format:check` on ARCHITECTURE.md.
- **Last, for the user:** list every memory left in the reply, each with its file and what it says in a line, for the user to review.
