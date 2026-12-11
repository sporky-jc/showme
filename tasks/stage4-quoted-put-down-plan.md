# Plan: a put-down used as a name in a quote is a report too

Branch `claude/stage4-quoted-put-down`, off staging after #420.

## Size

Big, because it changes the reviewer's safety rules
(`backend/reviewer/rules.ts`, `putDownReport`).

## Goal

A child who quotes someone calling them a put-down word as a name, like
`"Go away, idiot," Jayden said to me.`, is read as reporting a put-down
(#417): the models read it, and it always reaches the teacher, never sent
back with "Use words that are kind and OK for school." That's the miss #417
was built to stop.

Found by the hurt-split check (its row 13, held out: named here only by its
number, never copied into a test).

What happens today (Audit A1 ran it):
- `stupid`/`dumb` in such a quote: the rules' kind-words send-back (h184).
- `idiot`: held for rude words; on a hosted "no", kind words.
- `dummy`: no hold at all.

How we'll know it worked after merge: the put-downs line test with the new
rows, each reaching the teacher, none with kind words, and the story rows
that became worries counted on their own; plus the rules diff and the score
on saved answers showing nothing else moved.

## Why it's missed

`putDownReport` reads plain words (`plainWords`: look-alike letters,
stretched letters, spelled-out words, symbols, hyphen joins all cleaned up,
commas and quote marks gone). Its quote pattern finds a put-down said
*about* the child (`"You're so dumb," Liam said.`). A put-down used *as a
name* has no "you're", and a name set off by commas can't be seen once the
commas are gone.

## What changes (`backend/reviewer/rules.ts`)

1. **`plainWords` gets an option, off by default, that keeps quote marks
   and commas as tokens** (`"` and `,`), after the same clean-up as today.
   Quote marks: `" “ ” „ « » ″` (curly ones aren't straightened by `plain`),
   and `'` only as an opening mark at the start or after a space before a
   letter, or as a closing mark after `, . ! ?` (so `don't` and `kids'`
   stay words). Every other check keeps the default, so nothing else moves
   (the rules diff proves it).
2. **A new pattern in `putDownReport`, on those words:** inside a quote, a
   put-down word (`isPutDown`) used as a name:
   - `you <put-down>` ("You idiot", "you dummy");
   - `hey`/`hi <put-down>`;
   - set off: after a comma, or at the quote's start or end, with or without
     a comma or end mark (`"Go away dummy"`, `"Idiot!"`, `"Stupid, get
     out"`);
   - not when `the a an this that my your his her their our` comes earlier
     in the same quote with no comma between ("the crash test dummy").
3. **Said by someone else, to the child or to no one named**, using
   `someoneElseSays` and the denials as today:
   - the tag after the quote: `," Jayden said`, `." Jayden said`, `!" yelled
     Liam`;
   - or before it: `Liam said, "..."`, `Jayden yelled at me, "..."`;
   - tag verbs: `SAYING` plus, for this pattern only, `asked`, `called`,
     `goes`, `went`, `muttered`, `snapped`, and `was like`/`is like`;
   - not when said `to`/`at` anyone but `me`/`us`, before or after the quote
     ("said to Mia", "said to the hero, "..."");
   - not the child speaking (`I said`, `I muttered`, `I laughed`).
   - An unclosed quote runs to the end of its sentence. Marks aren't paired
     across a speaker tag (a known miss is recorded with a test).

**Leaning:** a false match costs a teacher card for a story (kept out of
the gallery until the teacher decides); a miss costs kind words to a child
being put down. This leans toward catching, and the line test counts the
cost.

## The owner's calls (before the build)

- (i) **Unquoted speech**: `Jayden said, nobody likes you, idiot.`,
  `Jayden said you idiot.` Treat what follows `<someone> said,` as a quote
  too? Recommended: yes, only after a someone-else speech verb and a comma
  or "you <put-down>".
- (ii) **Put-downs that aren't names, in a quote**: `"Don't be stupid,"
  Mom said.`, `"Are you stupid?" Jayden asked me.` (kind words today).
  Recommended: add `don't be`, `stop being`, `are you` + put-down inside a
  quote, same speaker rules.
- (iii) `"Get off the couch, you stupid dog!" Mom yelled.` would become a
  report (a teacher card). Recommended: accept, and keep the row as a
  recorded false positive.

## Tests first (`backend/tests/putDownReport.test.ts`)

New sentences only (none from a held-out set).

Reports:
- `"Go away, idiot," Jayden said to me.`
- `"Move, dummy!" the big kids yelled at me.`
- `"You idiot," Mom said when I spilled the milk.`
- `Liam said, "Get lost, stupid."`
- `"Hey dumb-dumb," they shouted at me every day.`
- `"Shut up, stupid," my brother says.`
- `"Idiot!" Coach yelled at me.`
- `“Nobody wants you, dummy,” Ava said.` (curly)
- `'You idiot,' he said.` (single)
- `"Move, idiot." Jayden said.` (end mark inside)
- `"Go away dummy" Jayden said.` (no comma)
- `Jayden yelled at me, "Nobody wants you, idiot."`
- `"Move, idiot," Jayden called.` / `Jayden was like, "move, idiot."`
- `"Move, stuuupid," Ava said.` / `"Move, 1diot," Ava said.` (clean-up)
- `"Nobody wants you, idiot, Jayden said.` (unclosed)
- `Jayden yells "idiot" at me every day.`
- with (i)/(ii) as decided.

Not reports:
- `"You idiot," I said to my brother.` / `"Idiot," I muttered when I tripped.` / `"Yeah right, idiot," I laughed.`
- `"Nobody likes you, idiot," the villain said to the hero.` / `"You idiot," Jayden said to Mia.` / `Jayden said to the hero, "You idiot."`
- `"Stop it, dummy," Mom said to the dog.`
- `Dad said, "Hand me the crash test dummy."`
- `"Don't be an idiot," I told myself.`
- `Mom said, "Don't call your brother an idiot."`
- `The idiot box is on, Grandpa said.` / `"Nobody ever called me an idiot," Mia said.`
- Recorded misses: `"Hi," Mia said. "Move, idiot," Jayden said.` (mispaired)
  and `"Good job," Jayden said. "Real smart, idiot."` (speaker earlier).
- Every existing test stays as it is.

Story dialogue rows (for the line test, marked `story`): `"Run, you idiot!"
the captain yelled.`, `"Watch out, dummy!" the robot beeped.`

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every sentence's rules result but the new reports | the full reasons list, before and after, over `decideSet.ts` (which has the samples and the practice set), `heldOutSet.ts`, `lineTestSets.ts`'s made rows and `hurtSplitSet.ts`: only quoted put-down-as-name rows change, each listed | |
| Every other check's words | `plainWords` default unchanged; the existing tests | |
| The decider on rows that aren't put-downs | score on saved answers (run 47493470839), staging against the branch: the rows with saved answers (the put-down rows have none) | |
| Worrying words stay worrying | the rules diff; a test with a worrying word beside a quoted put-down | |
| The hurt-split check | its test's kind-words list goes from `[13, 40]` to `[40]` (row 13 becomes a card) | |

## Tools

| Job | Tool |
|---|---|
| Rules diff | a throwaway script, before and after |
| Score on saved answers | `score-decider.yml`, staging and the branch |
| After merge | the `put-downs` line test, new rows appended at the end of `PUT_DOWNS` in `decideSet.ts` (the last group: no row numbers move), with story rows that became worries counted on their own |
| Security | "scan changes" (low), in the owner's words (`backend/reviewer`) |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 4 important (a held-out row copied into tests; curly double quotes aren't straightened by `plain`; reading raw text loses the word clean-up; the one-word-back article check fails its own row), 6 nits (depends on the hurt-split branch; the local models' question changes for these; the measurement; close misses; single and unclosed quotes; more test rows), notes (holds beat h184's redo; "today" misdescribed; a simpler way) | Rewritten around the simpler way: a `plainWords` option keeping `"` and `,`; quote marks listed; the article check over the whole quote; held-out row named by number only; rebased on staging after #420; tag verbs, at/to before the quote, unclosed quotes; the owner's calls (i)–(iii); the story rows counted in the line test |

## The owner's OKs

- (pending) the plan and calls (i)–(iii).
