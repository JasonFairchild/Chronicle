---
name: cr
description: Verify, review and draft a commit message for uncommitted work. Use when asked. Never commits.
---

# Getting a commit ready

The review covers everything the work changed, unless the user says otherwise: `git diff HEAD` and untracked files, here and in the private repo, `~/Projects/claude-workshop`, over however many sessions, and any file it wrote outside both, as `~/.claude/settings.json`. `git -C` is denied, so `cd` to the private repo and back. Each repo gets a commit of its own. Only step 2 goes to an agent, never the whole skill. Verification comes first, as evidence for the review; the message comes last, about what survived. Report in the order of the steps.

1. **Verify** with `npm run verify` and the unit, browser and Cypress specs covering the changed files. Skip what has been seen to pass since the code it covers last changed, in this session or in a pasted handover that names the run. A failure is the review's first finding. After the review, rerun what covers any fix it made. One line per spec or command: run or already passed, and the result.
2. **A fresh agent** answers step 3's questions in the background, unless the change is mechanical: a rename, a move or a call-site swap. A doc edit gets the agent, since a cut can leave a sentence false. It gets everything under review, the docs and verify's output, without this session's reasoning: it reads the code the way a reviewer will. It leaves out what only this session knows: what was asked for, what the user decided, whether a test was seen to fail, and what was redone.
3. **Review** by answering each question for this diff, with evidence, then weigh what the agent finds. Fix what's clearly wrong; raise judgment calls with the user. Report an answer by what it holds, in three groups, each in the questions' order:
   - **Worth reading,** in full: it needs the user's decision, it changed or threatens what the app does or how the code is shaped, or it would surprise someone who followed the session.
   - **Routine,** a line each: what you checked or fixed on your own judgment, as a stale comment or doc line.
   - **Nothing to report,** in one closing line: each question's number and bold name, as "6 - **Guards**", with a note in brackets only where it needs one.

   When unsure between the first two, take Routine, which still gives it a line; but a behaviour a spec no longer checks is always worth reading.

   The questions, ordered by importance, so one that removes code comes before questions about that code:
   1. **Correctness:** is it correct? Name the input, state or order of events most likely to break it, starting from .claude/skills/debug/SKILL.md#bitten-before, and say why none bite now.
   2. **Duplication:** does it build a second version of something that already exists — a screen hosting its own copy of what another screen owns, a helper parallel to an existing one, a second definition of one fact — or pass data through a component that doesn't own it? Should it reuse or unify with that instead?
   3. **Rules:** does it keep CLAUDE.md's rules and landmarks, judged against the rule and not against neighbouring code?
   4. **Test-only source:** does anything in source exist only for a spec, where the unused-code check can't see it (TESTING.md#test-only-source (§5.2))?
   5. **Smaller diff:** is there a part beyond what was asked that has no reason to be there, or something reused or deleted instead of added? Check the readers of what the diff changed for what only served the old form: a branch, fallback, name or test, or a function now thin enough to inline. Where it was meant to simplify, give net source lines first, and if they grew, say what the growth buys.
   6. **Guards:** is each new guard needed by the feature, or does it only cover a rare race? If the latter, is it the smallest backstop (CLAUDE.md#smallest-backstop (§1.2))? Where the diff changes a guard on anchors or on draft safety, or adds a way to edit what one protects, name a way in that the guard doesn't see, or say why there is none.
   7. **Lost assertions:** did any spec lose an assertion? Say what became of each behaviour it checked:
      - **Moved:** name the spec that checks it now.
      - **Gone:** name it, and where the user agreed to it. Their yes comes before the change; reading of it at the turn's end is too late. One agreed to in this session isn't argued again.
      - **Never a behaviour:** the assertion checked how the code works, not what it does, so nothing is lost.
   8. **Tests:** is each new or changed test at the right layer and in both runners (TESTING.md#proven-once (§3))? Was it seen to fail first, and seen again after any later change to what it checks or how it waits (write-tests skill)?
   9. **Docs:** do the docs in CLAUDE.md's table that cover this area still match the code?
   10. **Comments:** does any comment break CLAUDE.md#comments (§2)? Did any name or comment go stale? `npm run comments` lists each comment the diff adds or changes, file by file, and `npm run comments -- --since <commit or tree>` those since another start. Read each file's list together, and against the file's other comments, and cut what repeats.
   11. **Clarity:** could the developer you're working with explain every line in an interview? Is anything clever that could be plain?
   12. **Rework:** what in this work was redone, and would a line in a doc have got it right the first time? Flag it as CLAUDE.md#rework-to-rule says.

4. **If this commit is part of a plan**, rewrite its Status to read true once this commit lands: the next step and any check still to run, or `done YYYY-MM-DD` if it finishes the plan. Add to the plan any idea this session deferred or question it left open.
5. **Message,** one for each repo with changes. Chronicle's is public, so it says nothing of the private one's changes. A subject line under ~60 characters, then only what the diff can't say: why, and what a reviewer couldn't find in the code. Keep it short. Write each body paragraph as one line, never hard-wrapped, so it reflows in a narrow pane. Nothing bound to this session: no plan names, step numbers or chat, nothing that won't mean anything in a month. End with a `Co-Authored-By:` trailer for the model drafting it.
