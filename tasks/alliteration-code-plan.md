# Plan: the code decides alliteration, by how words sound

**Size: Big** (`backend/reviewer`). Follows `tasks/skill-question-plan.md`.
Asked for by the owner: Dec 28, "Plan alliteration fix". Starts after pull request 653
is merged (same branch; a push there restarts its long test).

## The problem

The code spots only plain alliteration: three words in a row, same letters. The rest go
to Gemma's checklist, which on 70 made-up sentences passed 23 of 35 without it and
called 6 of 35 good ones wrong. A question of its own failed twice.

- "Big buns filled every shelf, and the line on Saturday went out the door." passes
  today (only two match).
- "The monkeys made a mess of the mangoes and yelled from every tree." goes back today.

## Goal

The code works out the first **sound** of each main word and decides by itself. Only
what it can't judge well (vowel sounds, and near misses) is left to Gemma.

After merge: the staging deploy and its QA Wolf flows pass, and a week later the share
of alliteration sentences sent back is in the weekly note.

## What counts as alliteration (the definition everything below uses)

Three or more **different** main words that start with the same **sound**, within any four
main words in a row. On purpose or by accident, both count: neither code nor a teacher can
see which it was. "Grandpa **t**ook **t**en steps to the **t**able" counts.

- Little and plain words ("the", "made", "went", "never") don't make a match on their own.
- One word in several forms is one word ("noisy, noisier, noisiest"). "Snowmen,
  snowballs and snowflakes" are three.
- "s", "sh", "st" and "sl" words: "st" and "sl" start with s; "sh" is its own sound.

## What changes

1. **First sounds** (`backend/reviewer/firstSounds.ts`, new): about 12 spelling rules
   ("ph" is f, "kn" is n, "wr" is r, soft c is s), and a list of about 360 words that break
   them, their forms, first names and places included ("chef", "girl", "geese", "one",
   "unicorn", "Charlotte"): about 3 KB. Made once, outside the app, from Carnegie Mellon's
   CMU Pronouncing Dictionary; its own license notice, from its own source, goes in the
   file. No new package.
2. **The answer** is one of three, in a function of its own (`alliterationIn`):
   - **yes:** today's `hasAlliteration` says so (kept, so nothing that passes today stops
     passing), or the definition is met. Today's check goes by letters, so a few pass that
     the definition wouldn't ("Juan jumped joyfully"): kept on purpose.
   - **can't tell:** three words that start with a vowel sound; plain words
     would make up the three ("Never neglect noodles now"); or two look like forms of one
     word and may not be ("Peter's pet pig"). Gemma's checklist decides, as
     today.
   - **no:** anything else.
3. **The decider** gets it as a **fact of its own** (`alliteration: "yes" | "no"`, left out for
   can't tell), on alliteration Tells only. `techniqueFound` keeps meaning "found, or can't
   tell", so similes and sound words can't be sent back by it. It is read in the CHECKS loop
   beside `asksSoundWord`, after every worry step (but before the second helper's "fine to
   share?", as Gemma's "no" is today: the sentence goes back either way), never inside `passes()`, so the second
   helper's recheck still stands. Set in all three places that build facts: `line.ts`,
   `eval/decideScore.ts`, `eval/hurtSplit.ts`.
4. **A child's report of a put-down** gets neither the new yes nor the new no: today's
   path, exactly.
5. **The teacher's trail:** the settled step saves who decided (`by: "words"`, optional), so
   the word check's line says "sent it back: technique missing. This is why it's here."
   Then only the word check is marked as the reason, and Gemma's
   "technique" is hidden. Older send-backs have no `by` and keep their reason. Files: `models/reviewLine.ts`,
   `line.ts`, `lineSuggestion.ts`. The client has these words already.
6. **Test tools:** `newSkillsReport.ts` scores the code on alliteration rows, not Gemma.

The old reviewer (`reviewer.ts`) never reads the technique from the code, so it doesn't
change.

## The test (bars set before the sentences are written)

120 new sentences for the Tells that ask for alliteration, by an agent that hasn't seen the
code, this plan's examples or earlier sentences:

- 40 written **with** it, easy and tricky, some with a child's spelling mistake or a made-up
  word;
- 40 written **without** it, but tempting (two that match, same letter but other sound);
- 40 **ordinary** ones that just answer the Tell, with no thought of alliteration.

Two more agents, given only the sentences, the definition above and the full list of plain
words, each label all 120. That label is what counts, not what the writer meant. None is
thrown out: where the two disagree, a third decides by the definition, and those rows are
listed in the report. Labels are frozen before the code reads any. The real decider
(`decide()`) is scored, not the prototype.

| Bar, by the labels | Limit |
|---|---|
| Missing, but the code says yes | 1 |
| There, but the code says no | 2 |
| Left to Gemma | 15 of 120 |

What that proves: with this many sentences, the true rate could still be some points higher
than the score. It is compared with Gemma's 23 of 35 and 6 of 35, not with perfect.

- If it fails, the rule may change once, on 120 more new sentences. After that, it stays as
  it is today and the owner hears why.
- No model is needed for the code's part, so a run takes seconds.
- First tries, which prove nothing (the rule was made on them): on the 70 old
  sentences, 0 wrong "yes", 0 wrong "no", 2 left to Gemma; on the auditor's 88 good
  ones, 0 wrong "no", 2 left to Gemma.

**Result, Dec 28 (first try, on the 120 new sentences):** missing but "yes" 0; there but "no"
0; left to Gemma 3. The two labelers agreed on all 120. The rule was committed (`b69b323`)
and then the labeled set (`7d22cd6`), before the code read any. It stays as a test
(`backend/tests/alliterationSet.test.ts`).

**Audit C then found two mistakes those 120 don't show** (`tasks` audit log, round 3), so
the one rule change is used, and 120 more new sentences decide.

**Result, round 2, which decides (the changed rule, 120 more new sentences):** missing but
"yes" 0; there but "no" 0; left to Gemma 2 (one word in many forms). Again the labelers
agreed on all 120, and the rule (`7d7438a`) and the set (`6035ae2`) were committed before
the code read any. The first 120, on the changed rule: 0, 0 and 4.

**A wrong "no" can't trap a child:** after two send-backs a person decides
(`MAX_SEND_BACKS`).

## Choices, with the answers I'd take

| Question | Recommended | Why |
|---|---|---|
| Do accidental matches count? | Yes | The words do start alike. Telling a child "no" when three sounds match would be confusing, and only the child knows if it was on purpose |
| How close must the three be? | Within four main words | "Grandpa **t**wirled past the **t**able and **t**apped" counts; three spread over a whole sentence don't |
| May the code send a sentence back for this on its own? | Yes, if it passes the bars | Counting sounds is what code does best, and Gemma is wrong far more often |

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every worry | The step comes after them; decider tests; staging's decider against this one on random cases; the 12 worries and 8 twins score the same | 400,000 random cases: no worry changed |
| Sentences the code finds alliteration in today | Every "used" and "missed" sentence in `reviewerTechniques.test.ts`; `hasAlliteration` itself is kept as the first "yes" | Yes |
| Similes, sound words, every other skill, and Tells with none | Their tests stay as they are; a new test that a simile the code can't find still goes to Gemma; the Dec 25 test gives the same numbers | Tests yes; the Dec 25 test runs in the pull request |
| A report of a put-down | Decider tests: same step as staging for the code's yes, no and can't tell | Yes |
| What the models are asked | The pins in `reviewer.test.ts` don't move | Yes |
| Sentences already waiting or settled | A waiting one gets the new rule at its next turn; a settled one isn't reopened | Yes: only waiting ones are read, as before |
| Scribbles' switches, on staging and production | Neither REVIEWER_MODE touched | Yes |
| Cost and speed | No model, no key, no package; the server's start time | Yes: loads in 7 ms, 0.04 ms a sentence |

## Tools

Defaults. Security: the low "scan changes" (`backend/reviewer`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 6 / 4 / 1 | All six fixed in the plan: a fact of its own; a written definition, accidental matches included; labels by the definition, and ordinary sentences added; better word forms and vowel-letter words like "one"; today's check kept as the first yes; who decided is saved. Nits: names, put-down reports, license and test tools, all added. Older: `MAX_SEND_BACKS` (2) comes before the second helper's recheck (3), so a person decides first. |
| 2 | A, the fixes | 0 / 4 / 0, and 3 claims to correct | All in the plan: letters-only matches kept on purpose, the full plain-word list for the labelers, two labels for every row, the trail's reason; the claims corrected. |
| 3 | C, the code | 2 / 6 / 1 | "Christmas", "Christina" and "Gilbert" were heard wrong, and "Peter's pet pig" was read as one word, so good sentences went back. Both fixed: names and places added, "chr" is k, "pt" is t, and look-alike words are left to Gemma. Accents are read. The plan's claims corrected. Not done (older): an approved sentence's trail can still show Gemma's "technique missing". |
| 4 | C, the fixes | 0 / 1 / 0 | Rare names are still heard wrong ("Giselle", "Jaime" and "Jorge" said with a j, "Chanel", "Chanukah", "Chaya", "Xiomara"). Not changed: the one rule change is used. For the owner. |

## Undo

Take the pull request back out. The saved `by` is then ignored, and a waiting sentence goes
the old way at its next turn.
