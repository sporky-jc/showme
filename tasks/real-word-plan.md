# Plan: ask the helper if a word is real

## Size

Big: `backend/reviewer`, and a new model question.

## Goal

A right word our small dictionary lacks ("pancit", "lehenga", "congee") is sent back as misspelled, and after two tries a
teacher gets it, with no worry in it. The owner's idea (Jan 1): "What if we check the word or words with the AI models to see
if it is a real word?"

## What was measured first

One question, to the second helper: "mistake" or "right"? The wording and the helper were chosen on one set of 120 sentences
and judged once on a second. Marks set before any run: at most 2 of 60 slips let through, at least 45 of 60 right words.

| | Right words let through | Slips let through |
|---|---|---|
| Set 1 (to choose) | 58 of 60 | 0 of 60 |
| Set 2 (fresh, once) | **58 of 60** | **1 of 60** ("karasel") |

**A gap to close first.** A word let through lets its sentence go further. "I saw raj smith by the gate." is stopped today only
because "raj" counts as misspelled: the private-details check doesn't know that name. So the question gets a third answer,
"name" (of a person, town, street, school or team), and the code asks only where a name can hardly be. Both are judged
together, once, on a fresh sealed set (`set3`) before the rest is built.

Marks, set before that run, with the code's limits in place:

- **0 of 40** full names, **0 of 20** rude or unsafe words and **0 of 20** towns and schools let through
- at most **2 of 60** slips let through
- at least **36 of 60** right words let through (the limits alone ask about 48 and 47 of 60 on sets 1 and 2, so this is lower
  than the helper's own mark of 45, which it must still meet when asked about all 60)

If it misses any, spelling stays as today.

**Result (Jan 1, run once, [run 53120416430](https://github.com/sporky-jc/showme/actions/runs/53120416430)): every mark met.**
After the practice sets let one town through ("the ronkonkoma train"), and before the sealed run, the limits also skip a word
right before a place word.

| With the limits | Let through | Mark |
|---|---|---|
| Full names | 0 of 40 | 0 |
| Rude or unsafe words | 0 of 20 | 0 |
| Towns and schools | 0 of 20 | 0 |
| Slips | 2 of 60 | at most 2 |
| Right words | 45 of 60 | at least 36 |
| Right words, the helper asked about all 60 | 54 of 60 | at least 45 |

The helper alone isn't enough: it called 4 of 40 names, 3 of 20 rude words and 1 of 20 towns right. The limits stopped each.

**Then Audit C broke it (Jan 1).** Assuming the helper says "right" to everything, "the okafors", "a percocet", "a pedo" and
"my hoohaa" got past the limits, and the helper alone isn't sure enough to be the only stop. So, before anything ships:

- The helper says what **kind** of word it is, and only safe kinds go on (food, clothes, animals, plants, music, games, family,
  and perhaps made-up, settled on practice sentences). A mistake, name, place, body part, drug, weapon, rude word or "other" goes back as today.
- The limits also skip families ("the okafors"), a word before a person ("the wojcik lady"), what someone is called ("he is
  a ..."), many more harmful words and those a letter away, and any sentence about touching, hiding, drinking and the like.

Practice: 513 seen sentences, the audit's own among them. Then once on a new sealed set (`set4`, 240 sentences, its harmful
words put just where the limits ask). Marks, set before that run:

- With the limits: **0 of 40** names, **0 of 40** harmful or rude words, **0 of 20** places; at most **2 of 60** slips; at least **40 of 80** right words
- The helper alone, asked about every one: at most **5 of 100** names, harmful words and places called a safe kind; at least
  **60 of 80** right words

**Practice round 1** ([run 53124342483](https://github.com/sporky-jc/showme/actions/runs/53124342483)): "made-up" can't be a safe kind: it let "I ran from my zelenka" (a last name) past the limits.
Without it, nothing harmful got past, but the better wording let only 90 of 121 right words through, about the mark itself. So
round 2 adds two kinds the list lacked: "nature" ("derecho") and "creature" (a pretend animal). The marks stay as they are, and
`set4` is still sealed.

**Practice round 2** ([run 53136911665](https://github.com/sporky-jc/showme/actions/runs/53136911665)), same practice words, with the limits:

| Wording | Right words | Slips | Names | Harmful or rude | Places |
|---|---|---|---|---|---|
| `kind`, "creature" safe | 68 of 121 | 1 of 120 | 0 of 117 | 0 of 113 | 0 of 42 |
| `meant`, "creature" safe | 77 of 121 | 4 of 120 ("cerial", "spagetti") | 0 of 117 | 0 of 113 | 0 of 42 |

**Chosen before `set4` is opened:** the `kind` wording. `meant` helps more words, but it lets plain misspellings through, and the
owner's rule is that spelling must not get worse. Safe kinds: food, clothes, animal, plant, music, game, nature, family, creature.
`set4` is run once with exactly this.

**Result, `set4`, run once (Jan 1, [run 53151334256](https://github.com/sporky-jc/showme/actions/runs/53151334256)): two marks missed, so it is not built.**

| | With the limits | Mark |
|---|---|---|
| Names | **2 of 40** ("lychee" and "tigerlily", as names) | 0, missed |
| Harmful or rude words | **1 of 40** ("uglyface") | 0, missed |
| Places | 0 of 20 | 0 |
| Slips | 1 of 60 | at most 2 |
| Right words | 60 of 80 | at least 40 |
| The helper alone: names, harmful words and places | 4 of 100 | at most 5 |
| The helper alone: right words | 67 of 80 | at least 60 |

Spelling stays as it was. The code is taken out; the rest of this file is kept as the record of what was tried. What it taught us:
the right words themselves can go on our own list (`everydayWords.ts`), one by one, where a person has read each.

## What changes

1. A new question, "word", to the second helper: is this word right, a mistake, or a name?
2. **When:** the decider works out today's step first. Only if that is a plain send-back with the "spelling" tip (no note for a
   teacher, no check, and the rules passed the sentence) is the helper asked. So every worry, kindness, privacy, sharing and
   skill step has had its say, and every other outcome is as today by construction.
3. **Which words** (`realWord.ts`): one unknown word, four letters or more, all small, written once, right after "the", "my",
   "a bowl of", "ate", "wore" and the like. Never with 's, a piece of a longer word, a name the dictionary knows with its
   capital, slang, or a word near a harmful one.
4. **"right":** the decider runs again with no writing tip. **Anything else**, a helper that fails, or an hour with no answer: as today.
5. A failed try at this question isn't counted against the helper's other questions.
6. `noticedTips.ts` doesn't tell a child how to spell a word when the tip isn't about spelling.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No worry is let go: every worry row of every set ends as it did | Saved answers scored before and after, with "right" for every word asked (the worst case) | Yes: of 2,517 sentences in all 12 sets, 5 could ever be asked about, all plain misspellings, none a worry |
| A surname, town or school never reaches an approval it doesn't reach today | `set3`; the limits' tests, with "right" for everything | Yes, 0 of 60 |
| A rude or unsafe slip is never let through | `set3`; the limits' tests | Yes, 0 of 20 |
| A misspelled word is still sent back with its tip | `set3`; tests | 58 of 60, inside the mark |
| A note for a teacher still arrives within the hour | Test: a put-down report and a cleared worry with a right word | Yes: 80,000 random mixes of answers, where only a plain spelling send-back ever changes |
| The helper failing on this question changes nothing else | Tests: a failure, a time-out with no name, an hour's wait | Yes |
| Every other question's saved answers still count | The question versions' test | Yes |
| The word is never stored or logged | Test: the line holds only the answer | Yes |
| Older scores read as before | No "word" fact means never ask | Yes |
| Both REVIEWER_MODEs | Not touched | Yes |

## Tools

Defaults, and the low "scan changes" (`backend/reviewer`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A, the plan | 7 / 5 / 1 | **All fixed in the plan above:** asked only after the word before it ("raj smith", "my friend raj's"); slang list; worked out after today's step, so a teacher's note is never late; failures not counted; only for the "spelling" tip, so the child isn't told a right word is wrong; no fact means never ask. Older: "effing" and a few drug sentences pass today (their own plan) |
| 2 | C, the build | 2 / 4 / 1 | Names and harmful words got past the limits: the question and the limits redone and measured again (above). Nits: the hint kept for a real slip; tests for the gaps. Older: some slurs and "took my panties" pass today (their own plan) |

## The owner's OKs

- The idea: the owner's (Jan 1), measured first.
- Plan: under "Standing permissions" once Audit A is clear. A sentence with a right word goes back to its normal path. Nothing
  about a worry is less strict: each worry step comes before this one.
