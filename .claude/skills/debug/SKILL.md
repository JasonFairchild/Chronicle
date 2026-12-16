---
name: debug
description: Finding and fixing a bug in Chronicle — a failing or flaky test, wrong behavior in the app, or an error. Use before proposing any fix.
---

# Fixing a bug

No fix before a root cause. A fix that makes the symptom go away without one usually moves the bug.

1. **Reproduce it** as a failing test at the layer where it shows (write-tests skill), failing for the reason the bug names. If it only shows in the app, see it there first (run-app skill), then pin it in a test.
2. **Find the root cause.** Trace the wrong value back to where it was made, and read what the area's doc in CLAUDE.md's table says should hold. Check what changed recently in the files involved. A flaky test usually waits on time, or on an absence without a baseline (TESTING.md#absence-baseline (§4.3)). A test that fails in one runner only, or on setup rather than its assertion, may be one of the write-tests skill's `mechanics.md` entries.
   - <a id="bitten-before"></a>**Rule out what has bitten before:** a second tab writing in between; a write still in flight when its draft is sealed, discarded or left; a draft let go too early, or never; a check that sees only part of a change, as words without formatting; setup that runs after the first render, or a watcher that fires before its data is there.
3. **Test one hypothesis at a time**, with the smallest change that would confirm it. Take a failed attempt out before trying the next.
4. **After three failed fixes, stop.** The model of the code is wrong, not the fourth guess. Bring the user what each attempt showed and what that says about the design.
5. **Fix it, and see the test pass.** Then run the specs covering what changed.
6. **Report** the root cause, the invariant the fix relies on, and any edge case the fix opens.
