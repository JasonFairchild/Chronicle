# Mining a batch into episodes

The brief for a retro's miner; the batch's first lines say where to write and how to number. Don't read the docs: the synthesis judges what they cover. Where an episode needs more than its batch, read the session's transcript in `~/.claude/projects/` by its id, or the code as it stood: `git log --before=<time>` names the commit, and `git show <commit>:<path>` reads a file at it. Only read history, since checking out, switching or stashing would disturb the user's working tree; work uncommitted at the time isn't in git at all.

**Reading a batch.** The user often answers a reply's points by their labels, as "q2a". A commit marked "by time" sits under the nearest session, which may not be the one that made it. A line "(compacted here)" marks where the session's context was compacted, "auto" as it filled or "manual" by a `/compact`: after it, I may have lost what I knew before.

**An episode** is a place where the user's words moved the work: a proposal changed, a design shrank, a rule was born, cut or broken, a mistake was caught. A routine "do step 4" isn't one. A series across sessions is one episode.

**E3-1: Title.** When: dates, sessions with prompt numbers, commits.

- **Started as:** my first proposal. **Pushback:** the prompts that moved it, quoted short, and how many. **Ended as:** what landed.
- **Lesson:** one line, as guidance. **Kind:** intent (what the app does), design (how the code or docs are shaped) or process (how we work). **Generality:** one-off, recurs here, or general engineering.
- **Broke:** the rule or memory the session shows already said it, named, or nothing.
- **Caught by,** the first find, one of: the user reading output (a reply, plan, doc or skill); the user reading code or tests (source, a spec or a script); the user using the app; me, by reading, a manual run or a spike; a fresh agent; a check, or a red run the process required. Then what else took part.
- **Weight:** rounds of pushback (1, 2–3, 4+), and what a repeat would cost (high, medium, low), with one line on why.
- **Lives now as:** a named test or check, a doc line, a memory, or nowhere. Could a failing example or a check have stated it before the work?

The file opens with its source (sessions, commits) and ends with four lists:

- **Rework:** each thing redone, and whether a line or check landed for it, was offered and declined, or nothing was needed.
- **A doc left me guessing:** where a rule was missing or unclear.
- **Questions that left the design as it was:** one line each, so the synthesis doesn't overstate what the user's questions find.
- **Notes for the synthesis:** where the brief didn't fit, gaps in the extract, and patterns across episodes: anything you'd otherwise put only in your report, which a usage stop can lose.
