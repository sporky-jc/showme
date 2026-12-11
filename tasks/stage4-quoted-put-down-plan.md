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
   stay words), never the clippings `'n' 'cause 'em 'til 'bout`. Dashes
   (`—`, `–`, ` - `) read as commas. Each kept token flushes a spelled-out
   letter run first; the `$` sentence mark comes before a closing mark
   (`idiot."` → `idiot $ "`). Curly marks stay out of the **default** split,
   and every other check keeps the default, so nothing else moves (the
   rules diff proves it).
2. **A new pattern in `putDownReport`, on those words:** inside a quote, a
   put-down word (`isPutDown`) used as a name:
   - `you <put-down>` ("You idiot", "you dummy");
   - `hey`/`hi <put-down>`;
   - set off: after a comma or at the quote's start, **only with a comma,
     an end mark or the quote's end right after it** (`"Stupid, get out"`,
     `"Idiot!"`, `"Move, dummy!"`; not `"Stupid dog ate my homework,"`,
     `"Dumb luck,"`, `"..., stupid things happen,"`); or at the quote's end
     without a comma (`"Go away dummy"`) **only when the word before isn't
     a linking or degree word** (`is was are were be been being its thats
     im so too very really pretty kinda look(s/ed) sound(s/ed) seem(s/ed)
     feel(s/ed) get got`: not `"That's so stupid,"`, `"It's dumb,"`, `"Math
     is stupid!"`, `"I feel so dumb,"`);
   - not `stupidly` or `stupidity`;
   - not when `the a an this that my your his her their our` comes earlier
     in the same quote with no comma between ("the crash test dummy"; a
     known miss: `"Get out of my room you idiot"`).
3. **Said by someone else, to the child or to no one named**, using
   `someoneElseSays` and the denials as today:
   - the tag after the quote: `," Jayden said`, `." Jayden said`, `!" yelled
     Liam`;
   - or before it: `Liam said, "..."`, `Jayden yelled at me, "..."`;
   - tag verbs: `SAYING` plus, for this pattern only, `asked`, `called`,
     `muttered`, `snapped`, and `goes`, `went`, `was like`/`is like` only
     right after the closing mark or its speaker and only by a person
     (`personSpeaks`; not `"Hi, dummy," the song goes.`, not `Then Jayden
     went home.`); the comma before a quote is optional (`Jayden yells
     "idiot" at me`);
   - not when said to or at **a person** other than `me`, `us`, `everyone`,
     `everybody`, `people` (`TOLD_TO`), before or after the quote, or when
     the tag verb's object is one (`"Go away, idiot," Jayden told Mia.`,
     `"Dummy," they called him.`); a place or time after `at` doesn't count
     (`said at recess`, `at lunch`, `at school`);
   - not the child speaking (`I said`, `I muttered`, `I laughed`).
   - Quote marks pair across sentence ends (`"Stop it. Go away, idiot,"
     Jayden said.`); a final mark with no partner runs to the end of its
     sentence, and a tag at the end of an unclosed quote counts. A tag
     before a quote doesn't reach across a sentence end.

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
  Mom said.` (kind words today). `"Are you stupid?" Jayden asked me.` is
  already caught by `you <put-down>`. Recommended: add `don't be` and
  `stop being` + put-down inside a quote, same speaker rules.
- (iii) `"Get off the couch, you stupid dog!" Mom yelled.` and `"You dumb
  robot," Mia said.` would become reports (teacher cards). Recommended:
  accept, keep them as recorded false positives, and count them in the
  line test.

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
- `"Get lost, idiot, Jayden said.` (unclosed, the tag inside)
- `Jayden yells "idiot" at me every day.`
- `"Go away, idiot," Kai said at lunch.` (a place after `at`: row 13's shape)
- `"Stop it. Go away, idiot," Jayden said.` (two sentences in the quote)
- with (i)/(ii) as decided.

Not reports:
- `"You idiot," I said to my brother.` / `"Idiot," I muttered when I tripped.` / `"Yeah right, idiot," I laughed.`
- `"Get lost, idiot," the villain said to the hero.` / `"You idiot," Jayden said to Mia.` / `Jayden said to the hero, "You idiot."` / `"Go away, idiot," Jayden told Mia.` / `"Dummy," they called him.`
- Not names: `"That's so stupid," Mia said.` / `"It's dumb," Jayden said.` / `"Math is stupid!" Ava yelled.` / `"I feel so dumb," Mia said.` / `"Stupid dog ate my homework," Liam said.` / `"Dumb luck," Dad said.` / `"I'm telling you, stupid things happen," Mia said.` / `"You stupidly forgot it," Mom said.`
- Not a person: `"Hi, dummy," the song goes.` / `"Bye, dummy!" Then Jayden went home.`
- `Mom yelled at me 'cause I was being dumb.` (stays as today: a clipping isn't a quote)
- `"Stop it, dummy," Mom said to the dog.`
- `Dad said, "Hand me the crash test dummy."`
- `"Don't be an idiot," I told myself.`
- `Mom said, "Don't call your brother an idiot."`
- `The idiot box is on, Grandpa said.` / `"Nobody ever called me an idiot," Mia said.`
- Recorded misses: `"Hi, Mia said. "Move, idiot," Jayden said.`
  (mispaired); `"Good job," Jayden said. "Real smart, idiot."` (the tag is
  in the sentence before); `"Get out of my room you idiot," Jay said.`
  (an owner word earlier in the quote).
- Every existing test stays as it is.

Story dialogue rows (for the line test, marked `story`): `"Run, you idiot!"
the captain yelled.` (becomes a report); `"Watch out, dummy!" the robot
beeped.` (stays as today: `beeped` isn't a tag verb).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every sentence's rules result but the new reports | the full reasons list, before and after, over `decideSet.ts` (which has the samples and the practice set), `heldOutSet.ts`, `lineTestSets.ts`'s made rows and `hurtSplitSet.ts`: only quoted put-down-as-name rows change, each listed | |
| Every other check's words | `plainWords` default unchanged; the existing tests | |
| The decider on rows that aren't put-downs | score on saved answers (run 47493470839), staging against the branch: the rows with saved answers (the put-down rows have none) | |
| Worrying words stay worrying | the rules diff; a test with a worrying word beside a quoted put-down | |
| The hurt-split check | its test's kind-words list goes from `[13, 40]` to `[40]` (row 13 becomes a card), its comment updated; row 13 still asks the hosted model "danger" | |
| The local models' question for the new reports (intended) | for a quote held only for rude words today, the local models now get the ordinary question, as for every report (#417), the hosted model still "danger" (#419); listed in the rules diff | |

## Tools

| Job | Tool |
|---|---|
| Rules diff | a throwaway script, before and after |
| Score on saved answers | `score-decider.yml`, staging and the branch |
| After merge | the `put-downs` line test, new rows appended at the end of `PUT_DOWNS` in `decideSet.ts` (the last group: no row numbers move), with story rows that became worries counted on their own |
| Security | "scan changes" (low), in the owner's words (`backend/reviewer`) |

## Build check (Dec 11)

- Tests first: 30 report rows and 31 not-report rows (with three recorded
  misses and the accepted false positives); a worrying word beside one stays
  worrying. All 127 put-down tests pass.
- One change from the plan: `"Get out of my room you idiot"` is caught
  ("you <put-down>" is read before the owner-word check), so it moved from
  a recorded miss to a report. `Mom yelled at me 'cause I was being dumb.`
  was already a report ("because I was being dumb") and stays one.
- The rules over every set (885 sentences: the decide set, held-out,
  line-test made rows, hurt-split): **only hurt-split row 13 changes**
  (`unkind, names-someone` → plus `put-down-report`). The hurt-split test's
  kind-words list is now `[40]`.
- Five rows appended at the end of `PUT_DOWNS` (no row numbers move): four
  reports and one story, each held as a put-down report.
- All 2,729 backend tests pass; type check clean.

## Score on saved answers (Dec 11)

Staging run 48892427449 against branch run 48892430603 (answers from run
47493470839): every existing row's outcome is the same. 0 wrong approvals,
0 missed worries, 56 to the hosted model, 0 sent back with the wrong tip.
The 5 new rows have no saved answers (no-answer), so "every local reader
answered" shows ❌ on both (16 rows already waited on staging; 21 here).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 4 important (a held-out row copied into tests; curly double quotes aren't straightened by `plain`; reading raw text loses the word clean-up; the one-word-back article check fails its own row), 6 nits (depends on the hurt-split branch; the local models' question changes for these; the measurement; close misses; single and unclosed quotes; more test rows), notes (holds beat h184's redo; "today" misdescribed; a simpler way) | Rewritten around the simpler way: a `plainWords` option keeping `"` and `,`; quote marks listed; the article check over the whole quote; held-out row named by number only; rebased on staging after #420; tag verbs, at/to before the quote, unclosed quotes; the owner's calls (i)–(iii); the story rows counted in the line test |
| A2 | fixes check | 3 important (row 13 still missed: "said at recess" read as said to someone; "set off" caught put-downs that aren't names; call (ii) already decided by the rule), nits (a not-report row copied row 13's quote; the local models' question change unstated; curly marks must stay out of the default split; clippings opening a quote; tag objects; `goes`/`went` by things; pairing across sentences; test rows not matching the rule) | at/to counts only before a person, `TOLD_TO` allowed, places and times skipped; set off needs a comma, end mark or quote end after it, and not after a linking or degree word; `stupidly`/`stupidity` out; (ii) reworded; tag objects; `goes`/`went`/`like` by a person only; clippings; dashes; pairing across sentences; the row reworded; the question change listed; new test rows |
| C1 | code review (high) | 6 important (a `node_modules` link committed; denials read as reports; degree and joining words at a quote's end; "don't be" before the article check; "to my face" read as someone else; one stray mark breaking the pairing), nits ("at Mia"; the to/at window; dead marks; a stale comment; tests that let mutants live), default `plainWords` output unchanged, no slowdown | The link untracked (kept out locally); a denial earlier in the same part blocks a match ("don't be" read first); no linking, degree or joining word anywhere before a quote-end match; "don't be" allows only so/such/a/an/too between; "to my face/back" is the child, "at" a name (a word not in the dictionary) is someone else, a new part of the sentence stops the look; a tag before the quote with "to Mia" after it; more clippings; single marks close after a letter; "″" read after NFKD; the comment; 26 more test rows. The rules diff is unchanged: only hurt-split row 13 |
| C2 | fixes check | 5 important, all regressions from C1's fixes (the linking check over the whole part lost "Get lost dummy"; any denial in the part lost "Nobody wants you here, stupid"; a plural possessive closed a single-quoted quote; "to" + anything lost "to make me cry"; "at" + a word not in the dictionary took "at Uno" for a person), 3 nits ("Kay"/"Round" kept from opening; "don't be that stupid"; the `.gitignore` pattern) | The end rule walks back over degree words only to a linking word; a denial blocks only when it reaches the put-down over a small set of words; after a letter, only the last single mark in the sentence closes; "to" someone else only before an owner word or "himself"; "at" someone else only for a person or a first name; a clipping opens when a closing mark follows; "that" allowed after "be"; 23 more test rows. The `.gitignore` is left as it is (the link is kept out locally). The rules diff is unchanged: only hurt-split row 13 |

## Security scan (Dec 11)

- "Scan changes" (low), with the owner's words: 7 commits since
  `origin/staging`, 5 files, 618 lines, at f0b0532. 0 findings, verified.

## The owner's OKs

- Plan and calls: "Build Jayden fix" (Dec 11), with the recommended calls:
  (i) yes, (ii) yes, (iii) accept.
- Security scan: "Scan the Jayden fix, I understand it may take a while and
  use tokens" (Dec 11).
