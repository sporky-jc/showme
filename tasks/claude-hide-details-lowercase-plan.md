# Plan: spot more personal details, send them back with the privacy tip, and hide them from Cloudflare

## Size

Big, because it changes `backend/reviewer` (the reviewer's safety checks)
and what leaves the app with a child's words. Two pull requests.

## Goal

When a child writes personal details, Scribbles sends the sentence back
automatically with the tip it already has: "Leave out private things like
full names, addresses and phone numbers." No new teacher step. A teacher
still sees it only when there's also a worry, exactly as today. And a
child's personal details don't reach a hosted model (Cloudflare, or Groq
where it's on).

The owner's direction (Dec 18): don't change the review process, keep it
automated, and let the privacy tip do the work.

Background: today the rules already spot "my name is", "my school is",
"my address is", emails and phone numbers, and the line sends those back
with the privacy tip. #378 (Dec 9) hid capital surnames, zip codes and
full dates from the hosted model. The Dec 15 system review found what the
rules still miss: full names written in lower case, a name after a title
written in lower case, hyphenated names; and that the hiding before the
hosted model misses the same things and more (a phrase's later words,
spelled-out emails), and that the older reviewer sends sentences to its
hosted checks with no hiding step. The review's detailed notes stay off the
repo (it's public); this plan states goals only.

**Out of scope, said so in the doc:** the sense tagger (`backend/tagger`)
sends teacher-approved sentences to Cloudflare for word tagging (senses are
parked by the owner). A name the lists don't know can't always be caught.

How we'll know it worked after merge:
- The new tests pass (a table of sentences: spotted or not, and what may be
  sent).
- Over the made-up sets (practice, class week, held-out), before and after:
  how many sentences newly get the privacy tip, and how many sent copies
  change. Limit: no more than 2% of the practice and class-week sentences
  change; every one is read by hand in the audit, and any that's a false
  alarm (a kid's ordinary words) is fixed or listed for the owner.

## What changes

### PR 1: the review line

1. A new check, `hasNameDetails` in `rules.ts`, spots, in any case:
   - a first name on the name list followed by a surname-like word: not a
     common word (the spelling dictionary), not two letters or fewer away
     from one, and not itself a word when the first name is also a word
     ("max", "jack", "grace", "ruby", "luna");
   - a lower-case title (mr, mrs, ms, coach and the like) followed by a
     name. Capital titles stay as today: "Mrs Hill's voice" and "Coach
     Maria helped me" are fine;
   - names with a hyphen or an apostrophe.
2. It does NOT join `hasPersonalDetails`. So the worry steps, the welfare
   questions (the stricter ones for rude sentences), put-down reports and
   model-failed steps run exactly as today. It is used once, at the very
   end of the line, in the exported `decide()` wrapper, after
   `putDownReport`, and only at the outer call (the "both said not real"
   path calls `decideSteps`, not `decide()`). It touches only an `approve`
   or a `send-back` with no `teacher`, never an `ask-*` step; that result
   becomes a send-back with the privacy tip and no `check`, so other
   send-back counts don't grow. Anything going to a teacher still goes,
   unchanged. The result reaches `decide` as a new fact, `nameDetails`, set
   in `line.ts` `factsFor`, `eval/decideScore.ts` and `eval/hurtSplit.ts`.
   When `nameDetails` is set, the hosted writing-tie ask is skipped (the
   answer would be the privacy tip anyway).
3. The hiding before the hosted model (`hideContactDetails`) hides what
   `hasNameDetails` spots, plus a phrase's later words when they aren't
   common words, and spelled-out emails. After an address, house or school
   phrase, a common word (a danger word after "my house is on") stays.
4. The guard in `prepareShow`: not sent when `hasContactDetails`,
   `hasZipOrDate` (as today) or `hasNameDetails` still finds something in
   the hidden copy. Ages and
   phrases like "my name is [hidden]" or "on discord" are kept and sent,
   as today, so worries still reach the hosted check.
5. Tests, written first:
   - a table for each case, and "must stay" rows: first names alone, "my
     friend" with a first name, capital title plus surname, list names that
     are also words, two-letter misspellings after a name, pet names, ages,
     ordinary words after a phrase, a danger word after "my house is on";
   - line rows: each new case gets the privacy tip; with both models
     worried (hosted yes, no, timeout), model-failed, rude, put-down and
     meanOnly, the result is the same as without the name;
   - guard rows: an age is sent; a phrase plus [hidden] is sent.
6. `hurtSplit.test.ts` asserts `prepareShow` leaves the hurt-split rows
   alone; any row that changes is listed in the PR.

### PR 2: the older reviewer

1. Its hosted senders (the safety check, the welfare check on every path,
   the AI reviewers) get the hidden copy. A sender is hosted unless marked
   local; a local one gets the whole sentence. The guard runs once, before
   the safety check: if it holds, the result is today's `no-safety-check`
   hold (as when Cloudflare is down), so no sender is asked and no worry is
   flagged. No `contract.ts` change.
2. Its rules don't change, so its verdicts don't change when nothing is
   hidden. (In suggest mode the teacher decides every card already; decide
   mode turns it off.)
3. Comments made untrue are fixed (`ReviewInput`, the Cloudflare provider
   header), and `docs/ai-reviewer-setup.md`'s privacy line says what is
   true.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The review process: no new teacher step; a sentence going to a teacher today still does, by the same path | Line rows with and without the new name for every worry, rude, put-down and model-failed path | |
| New personal details get the privacy tip automatically | Line rows for each case | |
| Sentences without personal details are reviewed and sent as today | Existing tests; before/after (practice set fixes, held-out set reported only) | |
| False alarms stay rare | "Must stay" rows; ≤2% of practice-set sentences change, each read by hand | |
| Worries with ages or phrases still reach the hosted check | Guard rows | |
| Each hosted sender gets the hidden copy; local ones the whole sentence | PR 2 sender tests | `reviewerHiddenCopy.test.ts` |
| Older-reviewer verdicts don't change when nothing is hidden | PR 2 existing tests | `reviewer.test.ts` unchanged, passes |
| A held hidden copy in the older reviewer gives `no-safety-check`, no worry flag | PR 2 row | `reviewerHiddenHeld.test.ts` |
| Hosted asks a day | Counted before/after on the sets; no rise expected (writing-tie asks skipped for name details) | |
| `contract.ts` and the schema | Not in either diff | |

The hurt-split, soften and measure-reviewer scripts will read new copies,
so their numbers before and after aren't comparable: the PRs say so.

## A false alarm: option B (the owner, Dec 18)

A kid's ordinary words could be taken for a name. So:
- The privacy send-back from the end step carries `check: "privacy"` (a new
  `Counted` value; `decided.check` is a plain string, no schema change).
  Once a sentence has been sent back for it `RECHECK_AFTER` (3) times, the
  end step leaves the line's own result alone: the tip goes away and the
  sentence goes on as normal.
- The tip names the words: when a student's own sentence has the
  `privateDetails` tip and `hasNameDetails` finds words in it, its text
  (`contract/api.ts`, `OwnSentence`, worked out when it's sent, nothing
  saved) reads: Is "emma garcia" a real person? Leave out last names.
  Not when the rules found other personal details too (a phone number's
  tip stays as it is). The words are the child's own, from their own sentence; no
  model writes them. Other sentences keep today's text.
- Tests: the third send-back lets it go on; the tip shows the words; a
  `privateDetails` tip with no name words keeps today's text.

## Working alongside the Scribbles session

The "Scribbles AI review (Stages B-C)" session is building decide mode in
`backend/reviewer` (PR 4 next). Before building, send it a short note: the
functions these PRs change (`hasPersonalDetails`, `hideContactDetails`,
`prepareShow`, the older reviewer's senders), that more sentences will get
the privacy tip, and that `contract.ts` and the schema don't change. Rebase
onto its PRs as they merge.

## Tools

| Job | Tool |
|---|---|
| Security scan | `claude-security` "scan changes" at `low` on each PR (CLAUDE.md: `backend/reviewer`), only with the owner's words |
| Before/after numbers | The made-up sets in `backend/reviewer/eval`; no hosted model is asked |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Audit A (first plan) | 6 / 3 / 1 | Senders named; held outcome; hosted-only patterns; guard wording; false-alarm limits; tagger out of scope |
| 2 | Audit A round 2 | 2 / 6 / 0 | Friend's first name kept; danger word after "my house is on" kept |
| 3 | Owner, Dec 18 | — | Direction changed: no teacher holds; the privacy tip goes out automatically. Plan rewritten |
| 4 | Audit A on the rewritten plan | 5 / 3 / 1 | New check kept out of `hasPersonalDetails` (worry, welfare, put-down paths unchanged); guard narrowed so ages and phrases still reach the hosted check; capital titles left alone; must-stay rows widened; held-out set report-only; false-alarm loop put to the owner; PR 2 keeps the older reviewer's rules, rows for senders; hosted asks counted |
| 5 | Audit A round 2 (fixes) | 3 / 1 / 0 | End step placed in the `decide()` wrapper after `putDownReport`, outer call only, final steps only, new `nameDetails` fact in all three fact builders; guard keeps `hasZipOrDate`; older reviewer's held copy gives `no-safety-check` (no worry flag, no contract change); writing-tie ask skipped for name details. Two rounds done: owner's call |

## Before and after (PR 1)

| Set | Rows | Get the name tip | Hosted copy changed |
|---|---|---|---|
| Practice | 360 | 5 (1.4%) | 1 (0.3%) |
| Held-out (report only) | 250 | 1 (0.4%) | 0 |
| Decide set | 622 | 5 (0.8%) | 1 (0.2%) |

Each was read by hand: every name tip is a real full name in the row (no
false alarms). The copy change: "mr evans" is now hidden. (Measured again
after Audit C's fixes.)

## Audit C (PR 1)

| Round | Findings (important / nit / older) | What was done |
|---|---|---|
| 1 (high) | 4 / 5 / 0 | Writing ask skipped only when no teacher would be told either way; place words hidden as today, only a danger after "my house is on" kept; near-word asks cached and capped at 3 per sentence (worst case 2 s to 127 ms); "'s" after a name read; "dr" read as a word too, made-up titled people left out; pretend names left out the same way everywhere; the named tip only when no other personal details; a third name part hidden; decide rows pinned to their paths, with writing-tie rows |
| 2 | 0 / 5 / 0 | All four closed. Taken: the word-reading cap counts words, not asks, so a sentence reads the same whatever was asked before; made-up titled names narrowed; every later name part hidden. Left, no worse than staging: "dr" before a dictionary-word surname ("dr smith") isn't spotted (it's how "elm dr" stays fine); a pretend name between two name parts is held from the hosted model rather than hidden. Two rounds done |

## PR 2 checks

- Backend suite: 105 files, 3349 tests passed after Audit C's fixes. Type check clean.

## Audit C (PR 2)

| Round | Findings (important / nit / older) | What was done |
|---|---|---|
| 1 (high) | 1 / 6 / 2 | A held rude or put-down sentence keeps the rules' reasons, so the teacher still sees "puts them down"; the redo path counts only the checks it asks; a hold before sending still gives the teacher the spelling found; tests for the fallback provider and the put-down copy; docs say "last names" and name put-down reports. Left as the same as PR 1: the hiding can change an ordinary sentence's copy. Older: the measuring scripts' local URLs, the Tell sent whole |
| 2 | 0 / 1 / 1 | All closed. Left: a held put-down note doesn't add "No AI saw it." (client, true but shorter); the `no-safety-check` comment in contract.ts doesn't name this cause. Two rounds done |

## The owner's OKs

- Direction: Dec 18, in chat (privacy tip, automated, no review change)
- Plan: Dec 18, "Plan OK use B"
- Scans: Dec 18, "Scan OK" (PR 1 scan: 0 findings, verified, 50 s)
- PR 2 scan: Dec 18, "Scan OK" (0 findings, verified, 20 s)
- Note to the Scribbles session: Dec 18, with the plan OK
