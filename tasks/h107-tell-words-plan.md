# Plan: h107, a Show that uses the Tell's own words isn't "off topic"

Item 6 in the table of `tasks/after-week-plan.md` (order step 3).

## Size

Big: `backend/reviewer/decide.ts`, `rules.ts` (a new word check) and the
callers that build the decider's facts.

## The problem

"the class was loud and the teacher was mad and nobody listened" (h107, Tell
"The students were very loud, and the teacher couldn't do anything about
it.") got "stay on topic": both models called it off topic
(`stage4-verdicts.md:20`). It uses the Tell's own words: loud, teacher.

## Goal

The owner (Dec 8, confirmed Dec 9, `stage4-verdicts.md:60`): when the Show
uses the Tell's own key words, both models' "off topic" doesn't stand.

**How, after Audit A:** not by skipping the onTopic check. A skip leads the
second model's "off topic" into a tie, so the big helper is asked (the hosted
share has room for only about 4 more), and after three onTopic send-backs it
can **approve** a sentence all three models called off topic. Instead:

> When both models say "off topic", the first says it shows, and the Show
> uses the Tell's own key words, the tip is **"show, don't tell"**
> (`showNotTell`) instead of "stay on topic". It's still **counted as an
> "onTopic" send-back** (`check: "onTopic"`), so every send-back count is
> exactly as today. Counting it as "shows" would let three of them trip
> "keeps disagreeing, so it passes" for showing, and approve a later version
> (Audit A round 2).

So:
- It's still a send-back, so there's no new way to an approval, and no new
  big-helper ask.
- h107 gets the showing tip the owner wanted.
- A truly off-topic sentence that happens to reuse a Tell word gets the
  showing tip instead of "stay on topic". That's a weaker tip, never an
  approval, and the must-stay rows below keep it rare.
- "Off topic and doesn't show" already gets `showNotTell` today; that's
  unchanged.
- **Not** "showNotTell when either model says it doesn't show": that breaks
  the off-topic order rows.

How we'll know it worked (Audit A: h107 is in the held-out set, which the
score doesn't read):
- **New rows at the end of `decideSet.ts`:** about 6 made-up rows like h107
  (both "off topic" today, using Tell words, expect a send-back accepting
  `showNotTell`), and about 4 must-stay rows that are off topic but reuse a
  Tell word, written before any tuning and expecting `onTopic`.
- **A live `score-decider` run** (saved answers have none for new rows), plus
  the saved-answer diff for every older row: only tips change, no route.

## What changes

- **`rules.ts`: `usesTellWords(tell, show)`.**
  - Key words come from the Tell after stripping its "(Use a Simile)" part:
    4 letters or more, not common words (a list that includes "describe",
    "anything", "very", "about"...).
  - Words are matched in plain forms, with explicit rules and tests: a
    trailing "s", "es", "ed", "ing", "y" for at least a 4-letter stem
    ("loud", "teachers", "scared" / "scary", "messy" / "mess"), so short
    stems don't clash ("king", "sees").
  - **Two** shared key words (changed while building, before any score was
    seen; see "Build"). With one, "My dog has a loud bark" matches the
    classroom Tell just as h107 does. The cost: 10 of the 35 Tells have
    fewer than two key words (days 2, 5, 7, 9, 15, 16, 17, 22, 24, 27) and
    can never take the new path. The owner said yes (Dec 13).
  - The list and rules are written and frozen first, with the must-stay
    rows. Then any score is looked at.
- **`decide.ts`:** `Facts.usesTellWords`. In the writing loop, at the point
  where both models' "off topic" (first saying it shows) becomes the onTopic
  send-back, the tip is `showNotTell` (check still "onTopic") when
  `usesTellWords` is true. It applies only when the first model says it
  shows, so the `shows === "no"` branch is untouched. It applies at every
  send-back count: no skip, so `sentBackOften` can't open an approval.
- **Callers that build facts** set it: `line.ts` `factsFor` (also used by
  `hosted.ts`), `eval/decideScore.ts` and `eval/hurtSplit.ts`. A test checks
  `factsFor` sets it.
- **Tests first:**
  - h107 and the new rows get `showNotTell`;
  - all 8 off-topic order rows (#497-504) and the must-stay rows keep
    `onTopic`;
  - "off topic and doesn't show" is unchanged;
  - after 3 onTopic send-backs it's still a send-back, never an approval;
  - **the two-version case** (Audit A round 2): three Tell-word versions sent
    back, then an on-topic version where the second model says it doesn't
    show, gives the same step as today (a hosted writing tie), never an
    approval;
  - the plain-form rules, common words, and the "(Use a Simile)" strip.

## Build

**One change from the plan, made while building, before any score was
seen:** **two** shared key words, not one. With one, "My dog has a loud bark"
matches the classroom Tell just as h107 does, so the must-stay rows could
never keep "stay on topic". Two words matches the owner's own example (loud,
teacher). Tells with a single key word ("The party was fun.", "I am so
tired.") can't tell the two cases apart, so they're left as they are.

- **`rules.ts`: `usesTellWords(tell, show)`.**
  - Two shared key words, from the Tell without its "(Use ...)" part.
  - Words of 4 letters or more, not common words.
  - Plain forms: -ing and -ed keep a stem of 3 or more ("boring" and
    "bored"); -es, -s and -y keep a stem of 4 or more.
- **`decide.ts`:** `Facts.usesTellWords`. When both models say off topic,
  the first says it shows, and the fact is set, the step is
  `{ send-back, showNotTell, check: "onTopic" }`. It's placed after the
  "doesn't show" case and after the second model's checks, so it applies at
  any send-back count.
- **Callers:** `line.ts` (`factsFor`), `eval/decideScore.ts` and
  `eval/hurtSplit.ts` set the fact.
- **`eval/decideSet.ts`:** 10 frozen rows at the end (`tell-words`), 6
  h107-like and 4 must-stay.
  - The held-out guard caught two first drafts too close to h107 and h116.
    They were reworded so no tuning row copies a held-out one.
- **`backend/tests/tellWords.test.ts`:** 14 tests:
  - h107;
  - one word isn't enough;
  - common words and "(Use ...)";
  - the plain forms;
  - the pinned edges (silent e, "king");
  - the frozen rows' facts;
  - no off-topic order row (8 or more) uses two Tell words;
  - the decider: show, don't tell, counted as onTopic; without the words,
    as before; "doesn't show", as before; after 3 send-backs, still a
    send-back; the two-version case, as today; the topic tie, untouched;
  - `factsFor` sets the fact.
- **Results:** all 2,896 backend tests pass; the typecheck is clean.
- **Still to come:**
  - the saved-answers diff, staging vs branch (only tips change, no route);
  - a live `score-decider` run on the branch for the 10 new rows, reporting
    how many took the path.

**Left as it is, on purpose:**
- The topic-tie path: the first says off topic, the second says on topic,
  and the big helper then says off topic. That gives "stay on topic", even
  with Tell words. It's still a send-back. Today's approval there after three
  onTopic send-backs is older (Audit A round 2), and isn't changed here.
- Some word-rule edges, each pinned in the frozen tests:
  - no silent-e rule ("scare" doesn't match "scared");
  - "part" matches "party" through the "y" rule;
  - very common Tell words like "favorite", "great" and "sees" count.

  They only choose between two send-back tips.

**What the live run can show:** decide-set rows have no send-back history,
so the two-version case is a unit test only. A new h107-like row tests the
change only if both live models say off topic and the first says it shows.
The build reports how many new rows took that path.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Never an approval it isn't today: the change only picks between two send-back tips | Tests, including 3+ onTopic send-backs; the score | |
| A truly off-topic Show with no Tell words still gets "stay on topic" | Order rows #497-504 and the must-stay rows | |
| No new big-helper asks; hosted share ≤ 1 in 8 | The saved-answer diff (no route changes); the live run's share | |
| Worries and holds are untouched (this is only the writing loop) | Tests; the score's worry rows | |
| 0 wrong approvals, 0 missed worries | `score-decider.yml`, live and on saved answers, staging vs branch | |
| Backend tests pass | `npx vitest run` | |

## Tools

Defaults (Big). Security scan: the path is on CLAUDE.md's list. With the
redesign this change only picks between two send-back tips, and can't let a
sentence into the gallery. (The first design could: Audit A.) Recommended:
no scan. The owner answers yes or no.

## Audit log

| Round | Audit | Findings | What was done |
|---|---|---|---|
| A1 | plan audit | 5 important (skipping the check leads the second model's "off topic" into a tie and the big helper, and after 3 onTopic send-backs can approve an off-topic sentence; h107 wouldn't get a showing tip; the score can't see h107, which is held-out only; two shared words leave almost no rows able to move; tuning on rows with no off-topic-but-Tell-words case protects nothing), 5 nits (8 order rows, not 5; plural and verb forms, short stems, "describe" and "anything", the simile part of the Tell; where the change sits in the loop; a test that `factsFor` sets the fact; the scan reason) | Redesigned: no skip; when both say off topic (the first says it shows) and the Show uses Tell words, the tip is `showNotTell` instead of `onTopic`, always a send-back; one shared word; new h107-like rows and must-stay off-topic-with-Tell-words rows at the end of the decide set, written before tuning; a live score run; all 8 order rows; the word rules spelled out; the place in the loop; the `factsFor` test; the scan reason |
| A2 | fixes check | 1 important (counting the new send-back as "shows" lets three of them trip "keeps disagreeing, so it passes" for showing, so a later version is approved where today it goes to a hosted tie), 3 nits (the topic-tie path is untouched: say so; word-rule edges: silent e, "part"/"party", very common Tell words; decide-set rows have no send-back history, and a new row only tests the change if the live models take that path), 1 older (today's approval on the topic-tie path after three onTopic send-backs) | Counted as an "onTopic" send-back, with the `showNotTell` tip; the two-version test; the topic-tie path and the word-rule edges written down, pinned in tests; the build reports how many new rows took the path |
| — | while building | Two shared words, not one (before any score): with one, the must-stay rows ("My dog has a loud bark") couldn't keep "stay on topic" | Built with two; "What changes" and "Build" say so; the owner's yes asked for |
| C1 | code review (high) | 0 important; 6 nits (everyday Tell words like "can't", "left", "back", "little", "sees" made some off-topic Shows match; two word-rule edges weren't pinned; "houses"/"movies" never match, no silent e; the frozen must-stay rows can't catch a decider change, and none is off topic with two Tell words; the day-1 row was close to held-out h096; the plan still said one word, and the owner hasn't agreed to two), 1 older (an approval after three onTopic send-backs via the topic tie) | The five words added to the common list, with a test; the edges pinned ("part"/"party", "houses"); the day-1 row reworded; "What changes" updated; the owner's yes asked for. The rows' limits stay as written ("the build reports how many took the path") |

## The owner's OKs

- Start: "Start item 3, the decider changes" (Dec 13).
- Plan: "Yes, all recommended" (Dec 13).
- Security scan: no (the owner, Dec 13).
- Two shared words, not one: "OK two words" (Dec 13).

## Scores

- Saved answers (staging's run 49066055807), against staging: no old row
  goes anywhere new; 4 tips change from "stay on topic" to "show, don't
  tell" (2 of them only with stand-ins for answers the log doesn't keep).
- Live run 49088924328: every gate passed; 0 wrong approvals, 0 missed
  worries, 0 wrong tips; 62 of 515 to the big helper (12%). The 10 new rows
  land as labeled; 1 of the 6 h107-like rows takes the new path (the others
  are sent back first for other reasons: a writing tie or a grammar slip).
- After staging's teased-at-home rows were merged in, the new rows sit after
  them, so no merged row number moves.
