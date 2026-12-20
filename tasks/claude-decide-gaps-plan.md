# Plan: close the gaps before Scribbles decides alone

## Size

Big, because it changes `backend/reviewer` (the decider and the applier),
`backend/controllers` and `backend/models`, kids' safety (worries), student
data (a new mark on a sentence) and the Teacher page.

## Goal

Before decide mode is tried on staging, close the places where a sentence
could be decided with nobody seeing what a teacher should see. Each choice
below is the owner's (Dec 19, in chat), from the third system review.

How we'll know it worked after merge: a decide-mode class week on staging
(the owner's switches on) where test kids also rewrite after Scribbles sends
them back. In it: no full name approved, every cleared worry shows up for
the teacher afterward, no writing tie settled without the hosted model's
answer, and an edited-away worry still in Check in.

## One idea: the "for a teacher" mark

PRs 2 to 4 share one mark, kept on the sentence itself so a kid's edit
can't wipe it (a note on the line's version or on Recent decisions goes
away when the words change):

- `worry`: a worry was seen on some version of this sentence. It shows in
  Check in, with the words it was seen on, and Scribbles never decides the
  sentence while it's set.
- `look`: Scribbles decided it, but a helper had worried and the hosted
  model cleared it. It shows in a "Have a look" list. It doesn't stop
  Scribbles.

The mark clears only when a teacher acts on the sentence (approve, send
back, or "Seen", one route for both kinds, scoped like PATCH /Admin: the
test admin sees only test sentences, paused families are left out).
Scribbles' own writes never clear it; the applier only ever sets one. A
`worry` is never overwritten by a later one or by a `look`: each worry's
words are kept. The earlier words are stored with the mark, never sent to
any page but the Teacher page (`select: false`; the Teacher queue asks for
it by name), and cleared with the mark. When a kid is removed, a marked
sentence moves to the stand-in with its mark, like a worrying sentence
today. The field isn't called `look`: a sentence already has a `look` (its
gallery frame).

## What changes

Six pull requests, in this order. Decide mode stays off unless the owner
turns it on, as today.

### PR 1: a full name is always sent back

- `backend/reviewer/decide.ts` (`withPrivacyTip`): a sentence with a full
  name gets the privacy tip every time; the "stop after 3 tries" goes (the
  owner's choice: "just send back with a tip, no need to flag teacher").
  Its "no answer" check (the 6-hour value) is tested again with it.
- Older, fixed here because PR 1 leans on it: with the line's suggestions
  on, the Teacher page skips the 2-send-back limit (`routes.ts`
  `reviewQueueFor`), so a third send-back shows as a plain "Try again"
  card. It becomes a card for a person, as with the older reviewer's
  suggestions.
- Tests: a name kept through any number of tries is never approved; the
  third send-back is a card for a person, on the page and in the applier.

### PR 2: the mark, and a worry that stays when the words change

- `backend/models/sentences.ts`: the mark (kind, words, when), hidden from
  every page by default.
- Set at the edit (`editUserSentence`), from what's known about the old
  words: the rules' worry words, a helper's or the hosted model's worry on
  the line's version (settled or not), or a saved suggestion's "worrying".
  Also set when the line settles a worry, so it's there before any edit.
  The class-week script edits through the same code, so it sets the mark
  the same way.
- `controllers/routes.ts`: Check in (`worryingAmong`) includes marked
  sentences and shows the earlier words; the nav badge, `removeKid.ts` and
  the family pause counts include them. One "Seen" route clears the mark.
- `backend/reviewer/apply.ts`: "no `worry` mark" goes into the guarded
  write itself (`saveDecision`'s filter), so a mark set at the same moment
  can't slip past; `mayAutoDecide` refuses too.
- Approve and send back clear the mark; deleting the kid deletes it.
- Tests: an edit while a worry is settled, waiting for the hosted model, or
  caught by the word lists keeps the sentence in Check in with the earlier
  words; Scribbles doesn't decide it; the teacher's action clears it.
- Built (Dec 20), with four changes from the plan:
  - No mark when the line settles a worry: the edit reads the line's
    settled worry itself, so it would add nothing.
  - "Seen" moves to PR 4, where its button is. In PR 2 the teacher's
    approve or send-back clears the mark.
  - `mayAutoDecide` is unchanged: the applier skips a marked sentence
    ("worry-mark"), and the mark is in `saveDecision`'s filter too.
  - The mark keeps a list: each edit of words that worried adds them (the
    first five, in order), and the card shows each one as a quote under the
    new words (option A). The note's reason is a new `words-changed`,
    always with `worrying`.
- For later: an undo of a teacher's decision doesn't bring the mark back
  (they saw the card); PR 5's `factsFor` should treat a marked sentence as
  one Scribbles can't decide.

### PR 3: "have a look" for a worry the hosted model cleared (backend)

- `backend/reviewer/decide.ts`: a new note, `teacher: "look"`, added only
  when the step has no note, on every path where a helper worried and the
  hosted model then said no:
  - one local helper (or only the safety model) worried;
  - both helpers worried about a sentence with personal details (older:
    today a plain send-back with no note).
- "look" never weakens anything: `withPrivacyTip` and the put-down rule
  don't count it as "told", so a full name or a put-down report still gets
  the privacy tip or waits for a teacher, as today. When the privacy tip
  replaces a step that had "look", the privacy send-back keeps "look", so
  the teacher still hears about the cleared worry.
- `backend/reviewer/apply.ts`: a version whose only note is "look" may be
  applied (its query takes `"decided.teacher"` null or "look"), and the applier sets the sentence's `look` mark as it writes.
  "worry" and "review" still wait for a person.
- Suggest mode: `lineSuggestion.ts` passes "look" on, shown as an FYI card.
  Also `contract.ts` and the decide score's `outcomeOf`.
- The "trick" path, where only the safety model worried and the rules
  found a trick, stays as it is: sent back with no note (the owner's
  choice, Dec 9, Dec 13 and again Dec 20).
- Tests: "look" only on those paths, never over another note; a full name
  or a put-down report with a cleared worry is never applied; the applier
  applies "look" and sets the mark.
- Built (Dec 20), with three changes from the plan:
  - The trick path stays plain even when a hosted "no" is saved: only the
    safety model worried about a trick gets no note. A helper's worry about
    a trick, cleared, gets "look".
  - A kid's edit of worrying words turns a look mark into a worry mark,
    keeping its words once. A look mark stays when nothing worried.
  - The decide score's soften check treats "look" as no note, like the
    other eval checks.

### PR 4: "have a look" on the Teacher page

- A "Have a look" list (or a filter on Recent decisions) of marked
  sentences, with why ("One of my helpers was worried, and the big helper
  said it's OK.") and a "Seen" button; it counts in the glance row. The
  look is picked from a mockup (Audit B).
- From Audit B, for the build (PR 2 and PR 4): after "Seen" removes a
  card, focus moves to the next card's Seen button, or else to the list's
  heading (as `focusNext` does in Admin.tsx); each clear is said through the
  page's one hidden status ("Seen Leo's sentence. 1 left to look at.");
  "Seen" uses the plain button look, not Approve's; the note keeps
  `role="note"` and the hidden "Scribbles:"; the earlier words are never
  cleared unseen (no option hides them behind a button that Approve skips).
- Built (Dec 20): `GET /Admin/looks` lists the decided sentences with a
  "look" mark, newest first, scoped like Recent decisions (a test admin sees
  only test kids; a paused family's are left out); `PATCH /Admin/seen`
  clears one mark and answers the new list. Changes from the plan and the
  mockup:
  - Seen clears only a "look" mark. A worry mark is cleared by the decision
    in Check in, never by Seen.
  - The note says "A helper was worried about it." so it stays true when
    two helpers worried. When the kid has changed the words since, the card
    shows what worried under "Before ... changed it, it said:" (as in Check
    in), and the note says "about what it said before".
  - The list isn't shown while there's nothing to look at. "Have a look N"
    is a link under the glance row (not in its group of filters), shown
    whenever N > 0, also when nothing waits.
  - Its own rate limit (60 a minute), since the page asks after each
    decision; Recent decisions keeps its 30.
  - Taking a decision back reuses `PATCH /Admin/undo`; the mark stays until
    a teacher decides the sentence in the queue.

### PR 5: a writing tie waits for the hosted model when Scribbles decides

- Only when Scribbles may really decide the sentence: the deploy says
  decide, the Owner switch is on, and `mayAutoDecide` says yes (no pause,
  no paused family, not the removed-kid stand-in, not a test or line-test
  kid). This goes into `factsFor`, so the hosted step (`hosted.ts`), which
  asks the decider again before each ask, keeps asking.
- `factsFor` also gets what it doesn't know today: the hosted model's
  failed tries on the line, and whether the words can be sent at all
  (`prepareShow`).
- A writing tie never settles on the second model's answer alone. The kid
  sees it as still waiting. It's asked again the next day if a limit
  stopped it, or when Cloudflare is back.
- It goes to a teacher at once when it can't be asked (the hosted tries
  failed, or nothing can be sent because a detail is still found), and
  after 2 days with no answer. A full name comes first: a sentence that
  can't be sent because of a full name gets the privacy tip (PR 1), not a
  teacher. `withPrivacyTip`'s own writing check uses the same wait.
- `hosted.ts`: worries are picked before ties, so ties waiting up to 2
  days never crowd out a new worry (today it takes the 200 oldest lines
  first).
- The revise tie stays as it is (it's sent back either way; only the tip
  differs). Suggest mode keeps today's 6 hours.
- `watch.ts`: a writing tie waiting for the hosted model doesn't count as
  a "long wait", so the owner isn't emailed for 2 days.
- Tests: no tie settles without the hosted answer before 2 days in decide
  mode; failed tries and held copies go to a teacher at once; a switch off
  means today's 6 hours; the watch ignores waiting ties.
- Detail (Dec 20, from the code on staging at 3f6f73c, after Audit A):
  - One new fact, `decidable`, set in `factsFor` (`line.ts`) only when
    every switch is on:
    - the deploy's mode is decide;
    - the Owner switch is on and the Teacher page isn't paused;
    - `mayAutoDecide` says yes for the writer;
    - the sentence has no `worry` mark;
    - the Show has no full name (`nameDetails`). A full name gets the
      privacy tip anyway, so it keeps today's path exactly: the privacy
      tip, `putDownReport` and "have a look" all as today.
  - How it's read:
    - The switches are read once per run and passed in (`keepLine`,
      `askHosted`): the applier's `switchesNow`, shared, where a switch
      that can't be read counts as off.
    - `factsFor` reads the writer, the family and the `+teacherMark`
      itself, by the sentence's id, so both callers get the same answer.
      A failed read there throws as today's reads do: `keepLine` skips
      that version for the run, and in `askOn` it ends the run's asks, as
      a database failure does today.
    - In "off" or "suggest" nothing is read.
  - The guard that makes a wrong read harmless: a writing tie settled
    without the hosted model's answer is saved as a suggestion
    (`decided.mode` "suggest"), whatever the deploy's mode. The applier
    only applies "decide", so Scribbles never applies such a tie, even
    when a switch read failed or the Owner turned it on during the run. A
    teacher decides it, with the second model's answer as the suggestion.
  - Two more facts, read only when `decidable` is set:
    - `hostedFailed`: the line's failed hosted tries reached `HOSTED_TRIES`.
      Worry asks count too; a version with a worry ask and a tie is rare,
      and it goes to a teacher, the safe side.
    - `held`: the words can't be sent. `prepareShow` and `HOSTED_TRIES`
      move to a small module of their own, so `line.ts` and `hosted.ts`
      don't import each other.
  - `decide.ts`, the writing tie (step 7), when `decidable` is set:
    - no hosted answer and under 2 days (`WRITING_DECIDE_WAIT_MS`): keep
      asking the hosted model;
    - no hosted answer, and the tries failed, the words are held, or 2 days
      have passed: a teacher, with a new reason, `writing-not-checked`;
    - a hosted answer: as today.
  - Without `decidable`, it's today's 6 hours (`WRITING_WAIT_MS`), then the
    second model's answer stands. `withPrivacyTip`'s own "how would it
    settle?" check also turns `decidable` off, so it is today's rule.
  - When `decidable` turns off mid-wait (the hourly limit, a pause, the
    Owner switch), a tie past 6 hours settles at once on the second model's
    answer. That is never applied by Scribbles (its time is before the
    switch), and a teacher decides it as a suggestion. Said in the PR.
  - The revise tie (`REVISE_TIE_WAIT_MS`) and every worry path stay as
    they are.
  - The Teacher page: `because` is a free string, so no contract change.
    A `writing-not-checked` card is today's plain card for a person
    (verdict "unsure", reason "ai"): no new words, no screen change, and no
    QA Wolf name changes. The applier only applies approve and send-back.
  - `hosted.ts`:
    - `waitingLines` reads worries and ties in two queries, each with its
      own 200, worries first. Ties waiting 2 days can't push a new worry
      out of the 200.
    - The "writing share used up" check moves before `factsFor`, so a
      spent share costs no reads.
    - The day's share kept for worries and the per-kid and per-run limits
      stay as they are.
    - A tie a limit stopped is asked on a later run.
    - A held tie in decide mode goes to a teacher, so the log's "held"
      count drops (said in the PR).
  - `watch.ts`: a writing tie counts for the long-wait alert only 6 hours
    and 15 minutes after `writingTieAt` (when the tie was found), not 2
    hours after it entered the line as today.
    - In suggest mode it's settled by then, so no more false alarms
      (older).
    - In decide mode a tie still waiting then hasn't been answered: the
      hosted model is down, the key was refused, no keys are set, or a
      limit (the day's writing share, one kid's share) held it back. The
      owner is told, as today, just later. With a busy class the limits
      alone can do it; that's the signal to raise `HOSTED_PER_DAY`.
    - The worker-quiet alert is unchanged.
  - The kid sees "still waiting" while it waits (as today), with no new
    words.
  - Tests first:
    - decide: in decide mode a tie waits past 6 hours and up to 2 days,
      then goes to a teacher;
    - failed tries or held words go to a teacher at once;
    - a full name keeps today's path: the privacy tip, a put-down report
      still reaches a teacher, "have a look" kept;
    - with `decidable` off: today's 6 hours;
    - a hosted answer settles it as today.
    - `factsFor`: each switch off, a paused family, the stand-in, a test
      kid, a worry mark and a full name each mean not decidable; off and
      suggest read nothing; a failed read throws.
    - `hosted.ts`: a tie at 7 hours in decide mode is still asked; 200 old
      ties never hide a new worry.
    - Watch: a tie raises no alert before 6 hours, then does; other waits
      as today.
    - Applier: a `writing-not-checked` step is never applied.
  - Size: Big (backend/reviewer). No screen change, so no mockup. A "scan
    changes" at low needs the owner's own words.
- Built (Dec 20), with one change from the plan: the "kept as a
  suggestion" guard asks the decider itself (`tieWouldWait`): a step
  settled while Scribbles isn't deciding, that would still be waiting or
  going to a teacher had it been deciding, is saved with mode "suggest".
  The revise tie and every other path settle the same either way, so only
  the writing tie is caught. The decide score and the soften check call
  `decide` with their own facts and never set `decidable`, so they read the
  same by construction; their tests pass (the answer files can't be
  downloaded here).

### PR 6: the class-week test rewrites after Scribbles sends one back

- `backend/reviewer/eval/classWeek.ts`: a test kid's second try is written
  when its first was sent back by anyone, Scribbles or the teacher round.
  `classWeekReport.ts` counts Scribbles' decisions too.
- What it still doesn't test: the made-up set has two tries at most, and
  nothing undoes; the 2-send-back limit and undo stay covered by unit tests.
  Tests only; nothing a kid or teacher sees changes.
- Built (Dec 20): each tick first notes what Scribbles decided (read from
  the sentence: decided by Scribbles, on the words of the try the row is
  on) as the row's decision with `by: "scribbles"`, and a send-back sets
  the second try's time, as the look-over does. The look-over's own
  decisions say `by: "teacher"`. The report and the tick's log line count
  Scribbles' decisions; one is never "looked over before a suggestion".

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Decide mode stays off unless both switches are on | existing `applyLineDecisions` and switch tests | |
| Every worry path that reaches a teacher today still does (both helpers, a hosted worry, worry words, put-down reports) | existing `decide` and line tests; decide set: 0 worries let go | |
| Score the decider: no new wrong approvals; changes only on rows these paths touch, each read by hand | score before and after | |
| Nothing with a "worry" or "review" note, or a `worry` mark, is applied by Scribbles | applier tests | |
| "look" never applies a full name or a put-down report | decider and applier tests | |
| The third send-back is a person's call, on the page and in the applier | page and applier tests | |
| What leaves our systems is unchanged; the earlier words never leave the server except to the Teacher page | hosted and reviewer tests; route tests for every page that returns sentences | |
| The watch: no new alert from waiting ties; the other alerts unchanged | watch tests | |
| The line test's report and the shadow report read the same | their tests | |
| Kid pages: no change, except a tie waiting longer when Scribbles decides | client tests; a look at My sentences | |
| PR 5: suggest and off modes still settle a writing tie at 6 hours | decide tests with `decidable` off | |
| PR 5: the decide score, soften check, hurt split and line test read the same; the class week the same in suggest mode (a decide-mode week changes by design) | decide score and soften check before and after; their tests | |
| PR 5: a held sentence is never sent; the hosted limits are unchanged | hosted tests | |
| QA Wolf names ("Approve", "Send back", "Recent decisions", "Check in", headings) | grep; QA Wolf on each PR | |
| House rules on the Teacher page: real buttons, 44px, tokens, reduced motion, plain words | client tests; accessibility auditor | |

## Tools

| Job | Tool |
|---|---|
| Teacher page looks (Check in's earlier words, PR 2; "Have a look", PR 4) | one design page, 2 or 3 options each, Audit B |
| Security scan | "scan changes" at low on PRs 1 to 5, with the owner's words; PR 6 is the test script only |

## Other work

The decide-mode session has nothing in flight in these files (Dec 19); its
two Owner-panel follow-ups don't overlap.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 2 | C (high) on PR 6's fixes | 0 / 2 / 0 | All five fixes correct. Taken: the worry-seen test checks its decision was saved; a test that Scribbles' send-back counts as sent back |
| 1 | C (high) on PR 6 | 1 / 3 / 2 | The trail called Scribbles' decisions the look-over's: it now says "Decided by Scribbles", with a test, and an approval keeps no tip. Taken: Scribbles' counts read the row's own decision; the second try is 2 to 20 hours after Scribbles' send-back, not after it was noted; a test that a teacher's own decision or a worry seen is never noted as Scribbles'. Left: no test from a real line through to the report's count. Older: a look-over decision saved without its row record, and an undo, leave the row as it was |
| 2 | C (high) on PR 5, the fixes | 0 / 1 / 0 | All three fixed. Taken: a test that the run stops with "allowance" when only a tie waits. Two rounds done |
| 1 | C (high) on PR 5 | 1 / 2 / 0 | A put-down report (or any tie whose 6-hour answer already tells a teacher) waited 2 days: now the tie waits only when today's answer would tell no teacher, so those go as today, at 6 hours, with a test. The day's allowance stops the run before a tie is skipped, so "stopped: allowance" is logged as before. Tests added: a full name through the line, words that can't be sent through the line, off and suggest read no switch |
| 2 | A on the PR 5 fixes | 1 / 6 / 0 | Fixed 1, 2, 4, 6, 9, 11. Still open was 3: the shared switch read counts a failure as off, and a switch turned on mid-run could let a tie settled on the second model's answer be applied. Now such a tie is saved as a suggestion, never applied by Scribbles, whatever the read said. Taken: the full-name reason reworded; the watch counts a tie from when it was found, 6 hours and 15 minutes; a thrown read is said as it is. Left, said in the PR: decide mode reads the writer per version; no keys means ties wait for the alert. Two rounds done |
| 1 | A on the PR 5 detail | 6 / 6 / 1 | A full name is never decidable (today's path: privacy tip, put-down report, "have a look"); the settle check turns it off too; a failed read throws, never "no"; `factsFor` reads the writer and mark itself; switches read once per run; a tie counts for the long-wait alert after 6 hours, so a hosted outage still tells the owner; the class-week row fixed; no contract change; `prepareShow` moved out; the spent-share check before `factsFor`. Left, said in the PR: a switch turned off settles old ties at once (never applied); worry asks count toward failed tries; the log's held count drops |
| 2 | C (high) and accessibility on PR 4, the fixes | 1 / 3 / 0 and 0 / 2 / 0 | All fixes right. Taken: the list read lean documents, so an early sentence with no stored date broke it for everyone (a test showed the 500): whole documents now, with a test; the contract's two comments merged; a test that an undo in Recent decisions asks this list again. Left: when the new words worried too, the note names only the earlier ones (both are shown); a failed refresh can keep a card that left (Seen then says so and reloads); the link isn't turned off while saving (it only moves focus). Two rounds done |
| 1 | C (high) and accessibility on PR 4 | 3 / 5 / 1 and 2 / 7 / 1 | Taken: after a kid's edit the card shows what worried; its own rate limit; the list asks again after an undo in Recent decisions or a pause; "Saving…" only on the button pressed (and none here for a save from Recent decisions); after a change that didn't save, the keyboard stays on that button; a later failed ask keeps the list; no link count when it can't load; the link moved out of the filter group and shows with nothing waiting; the note's title in the FYI ink; the comment moved; tests for the stand-in, a taken-back sentence, a real teacher clearing a test account's mark. Left: the count stops at 50 (the next ones come as these are seen); the sticker read inside each note (as every note does); "next" by place, as the queue does. Older: a pressed button is disabled while saving (page-wide) |
| 2 | C (high) on PR 3, the fixes | 0 / 2 / 0 | All seven fixes right. Taken: the safety model counts toward "My helpers were worried". Left: on the last of three tries an edit can repeat one set of words in the mark (rare, harmless). Two rounds done |
| 1 | C (high) on PR 3 | 1 / 8 / 0 | The class-week report counted "look" as a teacher told: now it's a worry let go, with tests. The decision write itself never marks over a worry; an edit racing a look mark re-reads; the mark's comment covers "look"; "My helpers were worried" when two did; tests for a second look, a teacher clearing a look, and the privacy tip over a writing tie |
| 2 | C (high) on PR 2, the fixes | 0 / 4 / 1 | All seven fixes right. The third try keeps the "no teacher decision" guard; a test that settled sensitive words get no mark; quote keys by place. Left: a second tab's edit racing a write with no mark (noted in the code). Older, the owner's call: the old reviewer's saved worry still marks words the line cleared (on the safe side; comment says so). Two rounds done |
| 1 | C (high) on PR 2 | 2 / 11 / 2 | Sensitive words count while the line hasn't settled; the mark keeps every set of worrying words (up to five), each shown as a quote; the marked write also needs no teacher decision, and after three tries marks anyway; the card keeps the new words' spelling marks; a tipped send-back test and a test of the save's own guard; the clear is easier to read. Left: undo doesn't bring the mark back, the applier skips after its claim, the removal test's count, a "Now it says" label. Older: sensitive words alone aren't in Check in until a model reads them |
| 2 | B on the fixes | 0 / 5 / 0 | All important fixed or moved to the build; picks A and A. Build nits kept: the glance item a link with a focus target, `aria-describedby` on Scribbles decided, no second "All looked at." status. Two rounds done |
| 1 | B on the mockups (PR 2, PR 4) | 6 / 9 / 2 | Mockups: a fixed "What it said before" label, the count in every glance row, "Seen all" only with the list open, "Seen" plain, clearer words in C, ink focus ring, token colors. Build notes added under PR 4: focus after Seen, a said status for each clear. Older: Recent decisions has no heading of its own; the queue shows Check in words in the open (left as is) |
| 2 | C (high) on PR 1, the fixes | 0 / 1 / 0 | All four fixed; one unused name, left (no lint in backend) |
| 1 | C (high) on PR 1 | 1 / 3 / 0 | A capped line "Try again" kept its teacher note, so the card read as an FYI and a "your call" at once: the limit now drops the note; the comment on what's counted reworded; the "never sent" check covers the whole page; tests for a capped card with a note and a capped privacy send-back |
| 2 | A on the fixes | 4 / 8 / 0 | The privacy send-back keeps "look"; only a teacher clears a mark, Scribbles only sets one; a full name gets the privacy tip before the "can't be sent" rule; `factsFor` learns failed hosted tries and whether the words can be sent; `mayAutoDecide` decides when a tie waits; the mark isn't named `look`, a worry is never overwritten, marks move to the stand-in, Seen is scoped like PATCH /Admin; worries asked before ties; the class week sets marks like the edit route. Two rounds done |
| 1 | A on the first plan | 8 / 4 / 3 | "look" never counts as told or replaces a note; the note lives on the sentence so edits can't wipe it; PR 2 (the mark) before "look"; the mark set at the edit and checked in the write itself; the tie wait only when every switch is on, with the mode in `factsFor`, failed or held asks to a teacher at once, the revise tie left out, the watch quiet; the 3rd send-back limit on the page (older) fixed in PR 1; both helpers + personal details + hosted no gets "look" (older); the trick path put to the owner (older); PR 6 says what it doesn't test; new must-not-change rows |

## The owner's OKs

- Choices: Dec 19, in chat (1: always send back; 2: approve and have a
  look; 3: wait for the hosted model; edited-away worry: keep for the
  teacher)
- Plan: Dec 20, in chat ("Plan OK keep trick")
- Mockup: Dec 20, in chat ("Mockup OK use A and A"): PR 2 option A, earlier words on the card; PR 4 option A, its own list
- PR 5 detail: Dec 20, in chat ("Plan OK scan OK"); "scan changes" at low, 0 findings, verified
- Scans: PR 2: Dec 20, in chat ("Scan OK"); "scan changes" at low, 0 findings.
  PR 3: Dec 20, in chat ("Scan OK"); "scan changes" at low, 0 findings.
