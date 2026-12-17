# Retro rt2's changes

Status: next, 6f, which settles the report that 6b builds, then 6b, 6d and 6e (6c is done). Manual check: step 7's Stop hook, in one live turn.

## Context

rt2, the retro skill's first run, read the sessions of Nov 12 to Dec 14 for where the user's pushback moved the work, focused on the rule files, the skills and the retro itself. Its evidence is `retros/rt2/README.md` in the private repo, `~/Projects/claude-workshop`; its episodes are cited as E3-2, in `episodes-b3.md` beside it. From step 4 on, an item's label is its step's number and a letter, as 4a, and the retro's own ids are only in a step's heading and at the end of its evidence, for checking against that README. What it found:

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
- **A hook lives with the rules it holds.** The comment hook is the repo's, beside its other hooks, as CLAUDE.md holds the comment rules. The reply-form hook is in `~/Projects/claude-workshop/scripts/`, beside `turn-snapshot.mjs`, as the private instructions hold the reply's form.
- **No fourth wording where a line already broke three times.** The comment rules were broken three times by the same sentences, so they get a hook (E3-3, E6-13, E8-3).
- **A hook that blocks does so once per turn,** so a reply it can't fix doesn't loop. The comment hook uses up the start it recorded; the reply-form hook, which records none, passes when its input's `stop_hook_active` is set. A limit ([CLAUDE.md §1.4](/docs/CLAUDE.md#limits-are-decisions)): past it, a reply with a fault reaches the user as it does today. Measured Dec 14: a hook reading the largest transcript, 10.5 MB, takes about 120 ms, 85 of them Node starting; a block costs a second reply.
- **One small git module, not a wide one.** `scripts/git.ts` holds what several scripts share: a runner that throws where git fails, and the working tree as a git tree. The other git calls each do one job in one place: `repo.ts` reads another root and needs bytes, `skillHook.ts` wants only an exit status, and `checkStaged.ts` runs shell lines. `turn-snapshot.mjs` keeps its own copy of the tree snapshot, about ten lines, as a private script runs in every project and the repo's hook must run in a clone.
- **Rejected: moving `turn-snapshot.mjs` into the repo.** A script belongs in the repo when a clone can run it and it shows the work, and this fails that: the handover form is the user's, not the project's.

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
  - **`rm` and `mv` pass,** as Edit and Write can't do either, and step 12 moves memories to the trash.
  - **Rejected: denying every Bash edit.** 318 of those commands ran a formatter and 68 edited several files with `sed`; git shows the diff of those.
  - **Accepted:** a script saved to a file and then run is not seen. Nor is a `*.md` glob that takes in a private file, or a command behind a shell keyword, as in a loop or an `if`; no past command wrote a private file either way.
  - **Rejected: sharing `simpleCommands.ts`.** It drops redirect targets and heredoc bodies, the two things this needs, and a private hook that runs in every project would lean on one repo.
- **C5.** **Rare.** `skillHook.ts` is registered on Bash too, and reads the command: one that writes a checked-in `.md` or a spec gets the reminder an Edit would. A text match is enough, as a false one costs a line of context and nothing is denied.
- **Verify:** fed on stdin. C4 denies `sed -i` on the private instructions, the same after a `cd docs`, a `>>` to `MEMORY.md`, and a heredoc script calling `writeFileSync` on a memory. It passes `node ~/.claude/scripts/turn-snapshot.mjs size >/dev/null`, a `cp` of the private instructions to the scratchpad, a memory's `mv` to the trash, and `sed -i` on the repo's `.claude/settings.json`. C5 reminds on `sed -i` of `docs/TESTING.md` with the skill not loaded, and is silent once it is, and on an ignored `.md`.

### 3. Comments past one line, held at the turn's end (C1), and turns counted without agent reports (C3)

- **C1.** **Needed.**
  - A Stop hook, `scripts/hooks/commentHook.ts`, registered in `.claude/settings.json`. At a turn's end it lists each comment the turn added or changed that runs past one line, has a line past 100 columns (108 where a citation ends it), or leaves three words or fewer alone on its last line, and blocks with the list. Silent when there are none. A doc comment whose summary and tags take a line each isn't long, as each needs its own.
  - The block's reason is also the instruction, read only when it applies: cut each to a line, unless a second line holds a reason the first can't; shorten a comment whose last line dangles until that line goes, rather than rewrap it; and, for each one listed, cut what a nearby comment or a doc already says, and any mention of this session, by [CLAUDE.md §2.1](/docs/CLAUDE.md#one-line-why).
  - **Decision, with the user:** at each turn's end rather than in cr, to try. A comment's reason is clearest in the turn that wrote it, and a later turn's change to it is checked again while one left alone isn't, so churn across a session costs nothing. A comment kept is never named in the reply, **decided with the user:** the diff shows it, and naming each came to repeat the same one turn after turn. Where none changed, the reply isn't sent twice; the retro's reader takes the one before the hook as the turn's.
  - **Decision:** the hook keeps its own start tree, written at UserPromptSubmit through a private index as `turn-snapshot.mjs` does, so the repo doesn't lean on a private script. Its check deletes the tree, and a prompt writes one only where none is left, so a message sent mid-turn doesn't move the start, an interrupted turn is checked with the next, and the hook blocks once without reading `stop_hook_active`.
  - `listComments.ts` takes `--since <tree>`, defaulting to `HEAD` as now, so cr can list what came after a commit or tree. It moves only the start, so a staged-only review still lists unstaged comments too.
  - Retires cr Q11's sentences on marked comments, and the `comment-columns` memory (12j). That question keeps what one turn can't see: a comment repeating one from another turn, and one whose code changed while it didn't (5g).
  - **Evidence:** E8-3 shows it best: comments written by habit, one of them after cr had passed the listing, cut by the user. Also E3-3, E4-17, E5-3, E6-13, E9-15, E10-6.
  - **Both ends are trees.** A `git diff` from a tree to the working tree reads a file untracked at both ends as deleted, so the end is written as a tree too, which also ends the separate listing of untracked files.
- **C3.** **Rare.** `turn-snapshot.mjs`'s turn counter skips a prompt that opens `<agent-message` or `<task-notification`, which a background command or a failed agent sends, and so does `permissionHook.ts`. **Evidence:** E10-5: a background agent's report counted as a turn. In session `8c82ad36`, four agents stopped by the usage limit counted as turns too, each by its notification.
- **Verify:** planted, in an untracked file git doesn't ignore, removed after: a turn adding a three-line `//`, a two-line `/** */`, a one-line `//`, a one-line `//` of 110 columns, and one of 106 ending in a citation. The hook blocks naming the first two and the fourth, and passes at the next Stop. `npm run comments` with no argument lists what it lists today. A background agent's report between two prompts leaves the turns consecutive. **Manual check:** one live turn that adds a two-line comment: a pass is the agent sent back to cut or keep it; a fail is the turn ending with no second look.

### 4. The private instructions, `docs/CLAUDE.personal.md` (retro D1, D2, M2)

Read every turn.

- **4a.** **Needed.** Replace "State a behavior, a size or a saving only after running or counting it; otherwise say it's unchecked." with:
  > State a behavior, a size, a cost or a saving only after running or counting it in a way that could have shown it wrong; otherwise say it's unchecked, and recommend nothing that rests on it. When a design turns on one unknown, probe that alone first.
  - **Evidence:** A plan step put an unmeasured premise in, and the refactor built on it came in 27 lines larger than the code it unified. (E9-12, E7-23, E7-24, E8-5, E9-16, E10-16)
- **4b.** **Rare.** A bullet under "Handing over work":
  > Where commits fall is mine: don't offer to split work into commits, or to commit part of it apart.
  - **Evidence:** Separate commits offered twice in a session and declined twice. (E4-16, E1-6, E2-3, E9-14)
- **4c.** **Rare.** The `no-python` memory goes, with no line in its place: a reach for Python fails on its first call, and costs only that call. **Evidence:** Once in the range, before the memory existed. (E6-16)
- **4d.** **Needed.** Replace "Each item appears once, in the first section it fits" with:
  > - List the turn's ideas, and merge any that share a cause, a finding or a decision.
  > - Place each once, whole, in the first section below that fits any part of it.
  > - A pick of yours or a call of mine that comes up within another idea stays in that idea's point, opening "Picked:" or "Your call:".
  - **Evidence:** One finding, that task notifications arrive as prompts, was reported once for each script it touched, as two points in two sections.
- **Verify:** read it whole; the next turn's reply holds the new lines.

### 5. cr, `.claude/skills/cr/SKILL.md` (retro S1 to S4, S11, S15, S16)

All read when cr runs. Questions are numbered here as they stood before 5g, and the wording is as first agreed: the skill holds what landed.

- **5a.** **Needed.** Replace "The commit is everything uncommitted, `git diff HEAD` plus untracked files, unless the user says otherwise." with:
  > The review covers everything the work changed, unless the user says otherwise: `git diff HEAD`, untracked files, and any file outside git it wrote, as the private instructions or a script in `~/.claude/`. The commit is what git holds of it.
  - **Evidence:** The review skipped as "a doc edit" while the session's real work sat in a git-excluded file. (E10-7)
- **5b.** **Rare.** After that sentence:
  > Run it in the session that did the work; only step 2 goes to an agent.
  - **Evidence:** cr handed whole to a subagent, so both reviews were cold. (E3-17)
- **5c.** **Needed.** In step 2, replace "unless the change is mechanical (a rename, a call-site swap, a doc edit that leaves every rule and decision as it was)" with:
  > unless the change is mechanical: a rename, a move or a call-site swap. A doc edit gets the agent, since a cut can leave a sentence false.
  - **Evidence:** Doc cuts reported done with every check passing; a fresh agent found 19 places left unclear or wrong, five false against the code. (E7-6, E8-15, E10-7)
- **5d.** **Needed.** Replace step 4 with:
  > **If this commit is part of a plan**, rewrite its Status as write-plan says, to read true once this commit lands, adding any idea this session deferred or question it left open; or `done YYYY-MM-DD` if it finishes the plan.
  - **Evidence:** The plan's Status had grown into its history, and three ideas deferred in chat were lost. (E6-4, E7-4; lost ideas: E2-18, E3-15, E5-8)
- **5e.** **Rare.** In Q2, replace "(a second tab writing in between, a write landing mid-await, an empty or missing row)" with "(debug step 2 lists what has bitten here)". "An empty or missing row" moves into debug's list.
- **5f.** **Rare.** Step 5, the size line, goes: the turn footer's total row is the same count for the commit cr reviews by default (7 files, +903 −2 in both on Dec 14).
- **5g.** **Needed.** Every question is still answered, but an answer is reported by what it holds, not by its number, **decided with the user**.
  - Q1 folds into Q6, as both ask what the diff holds that it needn't.
  - Q10 asks only about docs. Its names and comments join Q11, which then also asks whether a name or a comment went stale.
  - In step 3, "'Nothing' is an answer. A question whose premise the diff lacks (no comment added, no guard touched) is skipped, and the skipped numbers go in one closing line." becomes:
    > Report an answer by what it holds, in three groups, each in the questions' order:
    >
    > - **Worth reading,** in full: it needs the user's decision, it changed or threatens what the app does or how the code is shaped, or it would surprise someone who followed the session.
    > - **Routine,** a line each: what you checked or fixed on your own judgment, as a stale comment or doc line.
    > - **Nothing,** in one closing line of numbers and topics, as where the diff adds no comment or touches no guard.
    >
    > When unsure, take the lower group, but a behaviour a spec no longer checks is always worth reading.
  - **Evidence:** the user, reading cr's reports through the range: Q1 restates the session's own reasons, Q1 and Q6 aim alike, and a question's number doesn't say whether its answer matters.
- **Verify:** read the skill whole; the next cr run shows 5a's scope in its step 1 line.

### 6. A private repo for the files this one can't hold

The private instructions, scripts and memory had no history: `turn-snapshot.mjs` keeps one copy of each, from before the last turn that edited it. **Decided with the user:** a git repo of their own, and before the next step, which changes those scripts.

- **6a.** **Needed.** A folder of its own, `~/Projects/claude-workshop`, holds the files, and `~/.claude` points to it. **Decided with the user:** not `~/.claude` itself, which also holds the login tokens and every transcript, kept out by an ignore file alone.
  - **The instructions:** `docs/CLAUDE.personal.md` moves there, and `~/.claude/CLAUDE.md` imports it from there.
  - **The scripts:** moved, with the paths to them in `~/.claude/settings.json` and the instructions.
  - **Memory:** moved, with `autoMemoryDirectory` in this repo's `.claude/settings.local.json`. Tried on Dec 16: a headless session in a scratch project read its memory index from another folder that way.
  - **`settings.json` stays** in `~/.claude`, untracked: Claude Code reads it only there and rewrites it.
  - The paths in `repoStats.ts`, `extract.ts`, `rmGuard.ts` and `bashEditHook.mjs` follow. `docs/CLAUDE.md` and the skills, hooks and tools tracked here stay, **decided with the user**, even where they'd serve another repo.
  - **Retros** move there from `docs/retros/`, **decided with the user:** their episodes quote the user's prompts, so they stay private. An extract's batches and histories are ignored, as it can write them again. `docs/spikes/` stays here: 38 of its 343 code files import this repo's by relative path.
  - The user opens `chronicle.code-workspace`, kept there, which lists this repo first, as a session starts in the first folder.
  - **It stays private,** with or without a remote. Skills and hooks found general enough to share could later become a plugin, in this repo or one of their own.
- **6b.** **Needed.** `turn-snapshot.mjs` takes its snapshot in both repos, each found by a fixed path, since a `cd` into a workspace folder moves the session there, so a private file gets its turn and total like any other, and Source Control shows its diff. The file table also lists, every turn, each other file changed since HEAD, in a second group below a divider row reading "not this turn", with its total and a dash for the turn. The `keep` mode goes, with its hook, its copies and opening each private diff, about 45 lines, **decided with the user**. What neither repo holds then shows in no table: `settings.json`, a draft plan in `docs/spikes/`, and a retro's batches and histories.
- **6c.** **Rare.** cr reviews that repo's uncommitted changes too, over however many sessions, and drafts it a message of its own.
- **6d.** **Rare.** Decide whether `bashEditHook.mjs` still earns its 145 lines, once git can show and undo a change to these files. What it would still give is an exact edit, refused where the text doesn't match. By Dec 17 it had refused three commands, two of them tests of it and one a harmless copy, for about 0.1 s on every Bash command, and `prettier --write` gets past it.
- **6e.** **Rare.** Lint for the private scripts, once 6b has rewritten `turn-snapshot.mjs`. `eslint.config.js` here takes `.mjs` into its three `**/*` globs, and the private repo's own config is one line re-exporting it, so the rules have one home and no `node_modules` is needed there. Tried on Dec 17: nothing new here, and ten errors there, nine in `turn-snapshot.mjs` and all about order. cr's first step then runs it there, with Prettier's check. Not knip or the citation check, which three scripts, all in use, give nothing to find.
- **6f.** **Needed.** Design the turn's report with the user before 6b builds it. **The problem:** matching a reply's points to the files and lines they changed. The table's why column links them, but the table is at the bottom and the points are above it, so both are never in view. On Dec 17 one turn's table had 23 rows.
  - **Decided with the user:**
    - The note "(outside Source Control)" goes.
    - The lines column gives each range up to four, not six, then how many and the stretch they span, as more columns are coming.
  - **The user's ideas, none decided,** and more to come:
    - An HTML report opened apart from the reply, where the table can be richer. It could hold the whole reply, which the user now leans to, as it gives more control of the form than the panel's Markdown. Scripts still do most of it, so it stays fast and the same every turn.
    - The table beside the rest of the reply, whichever form it takes.
    - A line link in a point that changes one specific thing. A wide change would need a list of lines or files, which doesn't help.
    - One table, not two: the totals as its last rows, and a cell for each of their columns on every file, perhaps with some of `repoStats.ts`'s counts, as citations.
    - Two total rows, for the session and since HEAD, if they differ often enough.
    - Files changed earlier in the session but not this turn, in a table of their own rather than 6b's group below a divider.
    - The why column goes, if a better link replaces it.
    - "removed after 65", a place where lines were only deleted, gets a shorter, clearer form, as "−65", or goes.
  - **To weigh with them:**
    - Step 7's Stop hook already reads the finished reply, so it could write the page itself, each point beside its files.
    - Or the agent gives the points as data and a script writes the page, its labels, order and groups included. The form then can't be wrong, so most of step 7's checks go: settle this before building them.
    - A hook that sends a reply back, as the comment hook does, has the whole reply written again, twice on Dec 17. A page could be written again by the script alone.
    - The panel also shows on the user's other devices, which a local page doesn't reach. So the user expects much of the reply to stay in the chat too, its form held less strictly once the page carries it.
  - **Probe first:** whether a page's links open a file at a line in VS Code, from its own preview and from a browser. Where it opens isn't a blocker: the user can keep it on another monitor.
  - **A tension:** `turn-snapshot.mjs` runs in every project, and `repoStats.ts`'s counts are this repo's.
- **Verify:** over two turns, `size` shows a private file's turn and total apart; `npm run stats` still counts the private instructions; a new session's context holds them once.

### 7. A Stop hook for the reply's form (retro C2)

- **7a.** **Needed.**
  - New `~/Projects/claude-workshop/scripts/replyFormHook.mjs`, registered as a Stop hook in `~/.claude/settings.json`. It reads the turn's last reply from the transcript and blocks it, with every fault in its reason, when:
    - it doesn't open with "Turn N";
    - a section heading's letter is out of the order Q, U, W, S, then a `---` line, then P, R, O, or repeats;
    - a bullet under a section, at any level, doesn't open with a bold label starting with that section's letter;
    - a line outside a fenced block starts an ordered list ("1." or "1)");
    - the turn ran cr, and the reply lacks one of its three groups by name: Worth reading, Routine, Nothing to report. **Evidence:** on Dec 17 a cr report kept their order and dropped their names.
  - **Evidence:** The outline's layout lived in a memory a compaction dropped, and drifted twice. (E9-11, E1-8, E4-15, E5-13, E7-8, E7-13, E7-14, E8-1, E10-8, E10-9, E10-11)
  - A label on every bullet, sub-bullets included, is **decided with the user**, to try; the private instructions say so already. **Evidence:** in session `5cae405b`, each of the first six turns' final replies had 3 to 13 bullets without one, each a reason or detail taken as part of the point above it.
  - It also marks the turn over for `turn-snapshot.mjs`, so a message sent mid-turn no longer starts a new turn, which numbers the reply one higher and leaves what came before out of the tables. **Evidence:** this happened on Dec 16, the first such message since turns were counted.
  - It also asks once about a likely repeat: two points outside R and S that share a backticked name that isn't a file's. The reason says to merge them, or send the reply again as it is. **Evidence:** over 22 replies in this form, it flags two pairs, one a plain repeat (one finding, reported once under U and once under W) and one arguable. Matching points that name each other's labels instead flags two pairs, neither a repeat, and misses that one.
  - **The VS Code panel honours a Stop hook's block,** as step 3's live check showed there on Dec 16, and so does a headless `claude -p` session, its prompt opening "afk" so a permission prompt is denied at once. So this step's check can be scripted too.
- **Verify:** fed on stdin, planted transcripts: a reply with an unlabelled U bullet, an unlabelled sub-bullet under Q, a "1." line, W before U and no "Turn" line is blocked with five faults named; the same reply fixed passes; two points under U and W that both name `tea-time` are named as a likely repeat, and two that both name `tea.ts` are not; a "1." inside a fence passes; any reply passes with `stop_hook_active` set. **Manual check:** one live turn whose reply has a bare U bullet: a pass is the reply coming back fixed in the same turn; a fail is it reaching the user as written.

### 8. CLAUDE.md, `docs/CLAUDE.md` (retro D3, D4)

Read every turn.

- **8a.** **Needed.** Append to §1.1, and the `standardize-over-tolerate` memory goes (12a):
  > Likewise where the repo is inconsistent: make it consistent once, offering the move with its counts, rather than write code or a rule that reads every variant. One-time churn, in tests or a diff's size, never decides a design.
  - **Evidence:** A new check set beside the function that holds the others, to spare 26 tests; the user had it folded in. (E6-9, E4-18, E5-1, E9-8)
- **8b.** **Rare.** The table's TESTING.md row becomes `| TESTING.md | how tests are written | any test, or a source file without a spec |`. [TESTING.md §3](/docs/TESTING.md#proven-once) holds spec-per-file, in its first rule.
- **Verify:** `npm run citations` and `npm run format:check`.

### 9. write-docs, `.claude/skills/write-docs/SKILL.md` (retro D5, D6)

Read with the skill, before editing a doc.

- **9a.** **Rare.** In rule 1, "lives in its doc comment" becomes "lives in its doc comment, at the comment rules' length (CLAUDE.md#one-line-why (§2.1))".
  - **Evidence:** Comments grown by moving a doc's fact into them, trimmed by the user. (E6-13, E9-2)
- **9b.** **Rare.** Rule 1 gains, before "State each fact once":
  > To choose a fact's home, first lay every statement of it side by side.
  - **Evidence:** One home found only once every statement was set side by side. (E8-16, E9-1, E10-2)
- **Verify:** `npm run citations`, `npm run format:check`.

### 10. write-plan, `.claude/skills/write-plan/SKILL.md` (retro S6)

- **10a** (read with the skill). **Needed.** In step 4's Steps bullet, "plus a manual check, where only the running app can show it: what to do and what to see." becomes:
  > plus a manual check, where only the running app can show it: what to do, and what a pass and a fail each look like. The agent runs every part a script can reach, and leaves the user only what needs eyes.
  - **Evidence:** The manual check deferred twice, then scripted at the user's push. (E5-21, E4-9, E5-9, E8-6, E9-10)
- **Verify:** `npm run format:check`.

### 11. debug, `.claude/skills/debug/SKILL.md` (retro S5)

- **11a** (read with the skill; its description is read every turn). **Needed.**
  - The description's list becomes "a failing or flaky test, a hang, wrong behavior in the app, or an error".
  - Step 2 gains, after its list of what has bitten before:
    > Where the fault looks like a library's, search its tracker (`gh search issues`) before probing it.
  - **Evidence:** The Vitest bug was already reported, and the tracker was searched last. (E10-1, E4-14, E6-11, E8-13)
- **Verify:** `npm run format:check`.

### 12. Memory, and ARCHITECTURE.md's header (retro M1, M3 to M12)

Each memory is read only when recalled, and its index line every turn. Each item is **rare**. A memory that goes moves to `docs/spikes/trash/`.

- **12a** `standardize-over-tolerate` goes, with 8a; its index line too.
- **12b** `user-background` drops its "Learning goal" paragraph and that paragraph's **Why:** line; "learning goal" leaves its description, and "learning to judge and name architecture" its index line. The private instructions' first bullet holds it.
- **12c** `data-durability-concern` keeps only the stance: no real use until data survives a browser clear, and backup or export is the gate. Why SQLite doesn't fix it is CHRONICLE_PLAN's SQLite entry; its link to the missing `chronicle-project` goes.
- **12d** `architecture-diagram` goes, with its index line. Its one rule found in no doc, "never omit a true edge for layout's sake", goes into ARCHITECTURE.md's header, **decided with the user**; write-docs step 9 and that header hold the rest.
- **12e** `spike-results-location` drops "The run-app skill says the same for drive flows."
- **12f** `codebase-size` goes, with its index line: `npm run stats` counts the repo at any commit or date, the same way each time, its own one snapshot included (`5a01e11`).
- **12g** `prompt-friendly-commands` is done: cut to what `permissionHook.ts` doesn't hold.
- **12h** `reload-stalls`: its description and index line give Dec 8's finding (the Claude window restored hidden; Ctrl+Alt+R reloads), and the body cuts "So the trigger is a long gap… not reloading" and the hedge "a keybinding for Reload Window", which the body later says is bound. Its pointer to HISTORY_REVIEW.md's 9f, for a worker thread for the hover, gives that step's finding instead, taken from git if step 1 has landed. **Evidence:** E8-13.
- **12i** `plan-means-chronicle-plan` names RETRO_RT2.md as its example in place of HISTORY_REVIEW.md.
- **12j** `comment-columns` goes, with step 3, which holds its width and its dangling words.
- **12k** `link-table-script` goes, with its index line: `npm run stats` gives the same breakdown, and its script stopped running when the resolver's exports changed.
- **12l** `permission-timeout` is trimmed, or merged into `prompt-friendly-commands`. What `permissionHook.ts` says itself goes, as the 10 minutes, "afk" and what a withdrawn prompt tells the agent. What it can't say stays: that the hooks are checked in to show work with AI, that an answer given first wins, that a failing hook leaves the prompt to the user, and where mobile push stands.
- **Verify:** `MEMORY.md` lists every memory file and no other; `npm run format:check` on ARCHITECTURE.md.
- **Last, for the user:** list every memory left in the reply, each with its file and what it says in a line, for the user to review.

### 13. One look at all the tooling and rules

- **13a.** **Needed.** In a session of its own, once the steps above have landed: read every script, hook, skill, tool and rule doc together, the private ones in `~/Projects/claude-workshop/` included, for what one step at a time can't show.
  - One job done by two pieces of logic. One pair is known: which files a Bash command writes, in `bashWrites.ts` and `bashEditHook.mjs`.
  - A rule stated twice, or one a hook now holds.
  - A gap: something the user still does or catches by hand that a script could.
  - What others have built: search the public Claude Code plugins for ones that do what these tools do, **asked for by the user**. For each match: adopt it, take an idea from it, or keep ours, and why.
  - Whatever else the wider view shows.
  - **What comes out** is a ranked list, each item with what it saves and what it costs, and nothing changes until the user says yes to it. A fresh agent reads the same files without this plan's reasoning, and its finds are weighed into the list.
- **Verify:** the report names every file read, and each item cites the code or line it rests on.

### 14. The closing counts

- **14a.** **Rare.** Run `npm run stats -- 2026-12-14` and put both tables whole in the private repo's `retros/rt2/README.md`, under "Range and counts", with the date and commit. The columns have settled by then, so the next retro has a full table to compare against. The date is the retro's end, so the change shown is what this plan did.
- **Verify:** the README's total row matches the command's.
