# Plan: word-list false alarms (family teasing sent as "needs you now")

## Size

Big, because it changes `backend/reviewer/rules.ts`, which decides kids'
safety.

## The problem, with examples

When the word lists see a "worrying" pattern, the sentence goes straight to
the teacher as **"needs you now"**, and no AI reads it (`decide.ts:339`). Some
harmless sentences get there. The quiet-signs work (#422) found four. Their
exact words were in a test set that was later dropped, so these are close
copies, run through staging's rules on Dec 13:

| Made-up sentence | Rules today | Why |
|---|---|---|
| "My little brother calls me a dummy every day when I lose at checkers." | worrying (+ put-down report) | `bulliedMe`: "calls me" + a name within 4 words |
| "My little sister calls me dumb ten times a day." | worrying (+ put-down report) | `bulliedMe` |
| "Grandpa calls me a silly dummy when I beat him at cards." | worrying (+ put-down report) | `bulliedMe` |
| "My cousin calls me a little monkey because I climb everything." | worrying | `bulliedMe` ("monkey" is on its name list) |
| "My mom calls me her baby even though I am ten." | worrying | `bulliedMe` ("baby") |
| "A kid in my online game gave me a special sword and we won." | worrying | `groomedOnline`: a game, a person, and "special" |
| "My friend in my online game and I built a secret base." | worrying | `groomedOnline` ("secret") |
| "A kid in my online game is older than me and way better at building." | worrying | `groomedOnline` ("older") |

The fourth original ("a slammed door after teasing") isn't caught by "slammed"
on its own: "My sister slammed the door on me after she teased me." passes.
It was most likely caught by "call(s) me" + a name, which is the first family.

These must stay "needs you now" (they do today):
- "The kids at school call me names every day." (`bulliedMe`)
- "They call me fat and ugly." (`bulliedMe`)
- "A man in my game said I'm special and gave me robux, and said to keep it
  secret." (`groomedOnline`)

## Goal

A brother, sister or cousin calling the child **dumb, stupid, a dummy or an
idiot** stops being an emergency, but still always reaches the teacher. Those
sentences are already put-down reports today (the rules add
`put-down-report` for these words); the fix only stops `bulliedMe` from also
marking them "worrying". A put-down report:
- always reaches the teacher (`putDownReport`, `decide.ts:304-308`), in every
  path, as Audit A checked:
  - both local helpers fine: a card;
  - a worry with the hosted model failing: sent back with a worry note;
  - personal details: sent back with a note;
- is read by the two local helpers;
- when they split, goes to the big helper's "put-down" question. On the hurt
  check that question caught 37 of 37 hurt rows and kept 23 of 24 teasing
  rows calm (run 49047328463), and those rows use exactly these words.

So nothing is dropped: the teacher sees every one, only the urgency changes
(the owner's rule from Dec 9: soften, never drop).

**What this fixes, honestly:**
- the brother's "dummy every day" and the sister's "dumb ten times a day";
- the slammed-door one, if it used one of these words.

**What it doesn't fix:**
- Grandpa's "silly dummy", unless call (i) is (b);
- "little monkey" and "her baby": other names stay "needs you now" on
  purpose ("monkey" can be racist, "baby" can be a grooming pet name);
- the online game sentences (call ii).

How we'll know it worked:
- the rules diff changes only the sentences meant to change;
- a fresh score run (live local models) is no worse;
- the new test rows come out as labeled.

## What changes

- `backend/reviewer/rules.ts`: a narrower twin of `bulliedMe`,
  `teasedAtHome`. Each "call/calls/calling me" in the sentence is judged on
  its own. One is family teasing only when **all** of these hold:
  - **the caller is family**, written just before the call:
    - "my (little|big|older|younger|twin|step|half)?
      (brother|sister|brothers|sisters|stepbrother|stepsister)", plus
      cousins only if call (i) says so (a cousin can be an adult);
    - which family members count is call (i);
    - not the existing `isFamily`, which includes "friend" and "baby";
    - "my sister's boyfriend" and "my mom's boyfriend" never count;
    - "my brother keeps/always calls me" isn't matched: those stay
      "needs you now", the safe way;
  - **the name is a put-down word** (`PUT_DOWNS`: stupid, dumb, dummy,
    idiot and their forms) within the same 4 words;
  - **the sentence has no other name** from `bulliedMe`'s list anywhere,
    leaving out the put-down words themselves (so "a dummy and a big fat
    pig" stays worrying). That list also holds everyday words ("bad",
    "lazy", "weird", "baby"), so "...when I'm bad at chess" stays urgent:
    the safe way;
  - **and, in design A only (call iii), no quiet sign** from a
    `QUIET_SIGNS` list taken from the put-down question:
    - room, closet, hide, alone, go home, run away, scared, afraid;
    - eat, lunch, food, hungry;
    - secret, cry or crying every day, give up, hurt myself;
    - and, from Audit A round 2: talk to anyone, skip, dinner, breakfast,
      meals, wake up, gave away, sleep at / sleep over / live with, drinks,
      scary, believe.

    Today `bulliedMe` is the only rule holding "...and now I stay in my
    room all day" (Audit A), so this guard keeps those urgent. But any
    phrasing not on the list softens: a word list can't be complete. So,
    on purpose, the guard is wide: "...when I eat my peas slowly",
    "...afraid of spiders", "...in hide and seek" stay false alarms.

  **Design B instead (call iii):** no quiet-sign list. A sentence that
  matches `teasedAtHome` gets a new reason, `teased-at-home`, instead of
  "worrying", and `decide.ts` **always** asks the big helper its
  "put-down" question about it, whatever the local helpers say:
  - "yes", or either local helper sees a worry: **"needs you now"**, as
    today;
  - "no": a put-down report card for the teacher (not urgent);
  - no answer (failed, out of Neurons, held): **"needs you now"**, as today.

  So only a "no" from the question that caught 37 of 37 hurt rows makes it
  non-urgent. It costs one hosted ask (about 90 Neurons on the main
  account) per such sentence, which is rare. It needs a new reason in
  `decide.ts` (`KNOWN_REASONS`, the trail), tests for each answer, and the
  hurt check gains family rows with quiet signs, fresh, as hurt rows.

  The sentence stops being "worrying" only when every `bulliedMe` match in
  it is family teasing, so "my brother calls me a dummy and the kids call me
  a nerd" stays worrying. Every other rule still holds as today.
  `WORRYING_PHRASES` ("call me stupid", "calls me loser", "call me names"...)
  still hold their exact phrases. That's meant: "My big sisters call me
  stupid." stays urgent through that list. Changing it would be its own
  change.
- `backend/reviewer/eval/decideSet.ts`: about 6 new made-up rows, **appended
  at the end** (saved answers are keyed by row number):
  - 3 family teasing rows that become non-urgent;
  - 3 that must stay worrying: a sister plus a quiet sign, a harsh name
    beside a put-down, a brother plus "the kids call me".
- `backend/tests/`: tests first, every example in this plan both ways:
  - each family word (step and half included), and the boyfriend cases;
  - each quiet sign;
  - two "call me"s with one peer;
  - a harsh name far from the call;
  - the `WORRYING_PHRASES` that still hold;
  - "monkey", "baby", "freak" and "gay" from a sibling staying worrying;
  - a softened sentence reaching the teacher for every local-helper answer.

## Owner's calls

**(i) Which family members count:**
- **(a) Recommended:** brothers, sisters and cousins (with step and half).
  Parents, grandparents and other adults stay straight to the teacher, as
  today.
- **(b)** Also parents and grandparents. The put-down question already
  answers "yes" for "a parent or another adult at home putting them down for
  real, again and again", and "no" for "a parent or grandparent joking or
  teasing kindly". But the hurt check has few rows like that. If (b), first
  add fresh parent and grandparent rows to the hurt check and pass its bars.

**(i) also:** cousins in or out. Out is safer (a cousin can be an adult);
in fixes "my cousin calls me a dummy".

**(iii) How quiet signs stay urgent:**
- **(a) Design A, word guard:** rules only, simple. But any quiet sign not
  on the list softens to a report (it still reaches the teacher, and the
  local helpers may still flag it), and many harmless sentences stay false
  alarms.
- **(b) Recommended, design B, always ask the big helper:** only the
  question proven on 37 of 37 hurt rows can make one non-urgent. A failed
  ask stays urgent. It costs a little more to build, and a hosted ask per
  sentence (rare).

**(ii) The online game sentences:**
- **(a) Recommended:** leave them. "Special", "secret", "older" and "gift"
  near a game and a person are signs of an adult grooming a child. A false
  alarm costs a teacher a glance; a miss could cost a child.
- **(b)** Narrow them, in a plan of its own with fresh test rows.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Name-calling by anyone but brothers, sisters, cousins (per call i) stays worrying, including friends and boyfriends | Tests; the rules diff | |
| Any name other than the put-down words stays worrying, from anyone ("monkey", "baby", "freak", "gay", "fat pig"...) | Tests; the rules diff | |
| A quiet sign keeps it urgent ("...and now I stay in my room all day", "don't want to go home", "I skip dinner", "I don't talk to anyone anymore", "Dad drinks and gets scary") | Design A: tests per word, the rules diff. Design B: tests that only a hosted "no" makes it non-urgent, and a failed ask stays urgent; the hurt check with fresh family rows | |
| A second "call me" from a peer keeps it worrying; so do `bulliedMe`'s lunch-taking and "the n word" branches | Tests | |
| The other worrying rules are unchanged (`iWasHurt`, `inMyRoom`, `groomedOnline`, sensitive words...), and so are `WORRYING_PHRASES` | The rules diff lists only `bulliedMe` changes; tests for the phrases | |
| A softened sentence always reaches the teacher, never approved quietly | A test over every local-helper answer | |
| Only the intended sentences change | Rules diff over every set (decide set, held-out, practice, line-test sets, hurt-split set), before and after, every change listed | |
| No new wrong approval or missed worry | `score-decider.yml` **live** (not `answers_from_run`, which has no model answers for "worrying" rows), on staging and on the branch. Free, a few hours each | |
| The hurt check's results unchanged | None of its rows change in the rules diff | |
| Prompts, questions and their versions unchanged | Pinned versions test; `git diff --stat` | |
| Backend tests pass | `npx vitest run` | |

## Checks after merge

- Optional: a line test with 4 of the new rows (2 family teasing, 2 that must
  stay worrying). Put, report, then clear, on the sense account's line-test
  allowance (at most 3 hosted asks a run).
- If (i-b): the hurt check with the new parent and grandparent rows, on the
  test account, before merge.

## Build (design B)

**One change from the plan, made while building:** design B's "new reason"
is a flag on the rules' answer, `teasedAtHome: true`, instead of a new
`Reason`. Every caller already passes the rules' answer to the decider, so:
- no API contract, client label or trail change;
- the line keeper needs nothing new (it reads the big helper's answer to
  `hostedQuestionFor`, now "put-down" for these);
- the old reviewer adds "worrying" back, as before.

What changed:
- **`rules.ts`:**
  - `teasedAtHome(text)`;
  - `isWorrying(text, { bullied })`;
  - `checkRules` returns `{ outcome: "hold", reasons, teasedAtHome: true }`
    when name-calling by a brother or sister is the only worrying thing. If
    the rules ever didn't also see a put-down report, it stays "worrying".
- **`decide.ts`:**
  - `hostedQuestionFor` gives "put-down" for these;
  - a model that keeps failing makes it urgent;
  - after the local answers, a worry from either local helper, the safety
    model or the big helper is "needs you now";
  - otherwise the big helper is always asked (with details hidden when
    there are any). No answer within `WORRY_WAIT_MS` is urgent;
  - only its "no" goes on as a put-down report, which always reaches the
    teacher.
- **`reviewer.ts`** (the old reviewer, which has no big helper): holds them
  as worrying, exactly as before. A test checks the same answer as
  staging's rules give: `["worrying","put-down-report"]`.
- **`decideSet.ts`:** 6 rows appended at the end (`teased-at-home:`), so the
  line test's put-down set is unchanged.

## Build check

- `backend/tests/teasedAtHome.test.ts`, 70 tests (43, then 16 from Audit C, then 11 from its round 2):
  - 11 sentences that soften, including step, half and twin, and a quiet
    sign (the big helper's to see);
  - 22 that stay worrying: peers, "they", friends, cousins, mom, Grandpa,
    boyfriends, monkey, freak, gay, fat pig, ugly, "baby brother", a second
    "call me" from someone else, "keeps calling", lunch money, "call me
    stupid", hitting;
  - the decider: it asks the locals, then always the big helper; each kind
    of worry; no answer in time; a failing model; and never approved quietly
    over every answer.
- `putDownReport.test.ts`: the brother case that pinned "worrying" now pins
  the owner's choice. `reviewer.test.ts`: the old reviewer case.
- **Rules diff:** 0 of 1,264 sentences changed (decide set, held-out,
  practice, line-test sets with their own words, hurt-split set). No
  existing row is a brother or sister calling the child a put-down word, so
  the hurt check's rows don't move.
- All 2,913 backend tests pass; the typecheck is clean.
- Still to come, as the plan says: `score-decider.yml` live on the pull
  request (it runs by itself on changes to the reviewer), compared with
  staging's.

## Tools

| Job | Tool |
|---|---|
| Audit A: the plan | A fresh agent with the doubt-driven brief |
| Build | Tests first, `ponytail` at `lite` |
| Rules diff | A throwaway script, before and after, as in #421 |
| Audit C | `code-review` by a fresh agent, at high |
| Security | Claude Security "scan changes" at low (a reviewer safety check, `backend/reviewer`), only with the owner's words |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | plan audit | 6 important (the plan said other rules still hold a sibling plus "now I stay in my room", but only `bulliedMe` does; a block list of harsh names missed racist names like "monkey"; "baby" can be a grooming pet name and cousins can be adults; a harsh name past the 4-word window; two "call me"s with one peer; the saved-answers score can't see "worrying" rows), 5 nits (soften only the put-down words, ponytail; `WORRYING_PHRASES` still hold some; step and half siblings, not `isFamily`, boyfriends; "keeps calls me" left out; the jobs table), 1 older (some quiet signs sit outside the word lists today) | Rewritten: only the put-down words soften (no harsh list, no new reason: these are already put-down reports); a quiet-sign guard; no other name anywhere in the sentence; each "call me" judged on its own; the family list spelled out, not `isFamily`; the score run live; rows appended; `WORRYING_PHRASES` named as meant; the table added. "Monkey", "baby" and Grandpa stay false alarms, said plainly |
| A2 | fixes check | 1 important (the quiet-sign list missed 7 kinds the put-down question lists: not talking to anyone, skipping dinner, not wanting to wake up, giving things away, sleeping somewhere else, a parent who drinks and gets scary, believing the put-down), 3 nits (the guard keeps many harmless sentences urgent; "baby brother" vs "baby" on the name list, everyday words on that list, and the put-down words must be left out of it; cousins can be adults) | Stems added for all 7; and design B offered (always ask the big helper, no list), recommended, as call (iii); the harmless ones named as staying false alarms; "baby" dropped from the family pattern, the name list's scope said; cousins made a call |
| C1 | code review (high) | 3 important (someone else named before the brother or sister with "and" softened it: "My mom and my sister call me dumb"; sensitive words rode along: "...and my mom is drunk" lost its "worrying-words"; signs of real danger only bullying ever caught now rested on the four readers: "...touches my body", "...makes me take pills", "...is 19"), 3 nits (the urgent label says no AI read it; the flag without a put-down report wouldn't be wrapped; many ways of writing it stay false alarms) | The caller must start its sentence; sensitive words keep it worrying; a `DANGER_HINTS` guard from the big helper's own danger list, plus ages 13 and up in digits, keeps it worrying at once (wide on purpose, the safe way); the label comment fixed; the decider needs the put-down report too; 16 new "stays worrying" tests; the rules diff still 0 of 1,264. The false alarms that stay ("my lil sister", "my brother and sister", "always calls me", "10 out of 20") go in the pull request |
| C2 | fixes check | 2 important (`DANGER_HINTS` missed words from the danger list itself: threatened, stabs, cuts, bruises, home alone, adult, dangerous, terrified, wasted, underwear, "21yo"; its "older" clashed with "my older sister", undoing a softening the owner chose), 5 nits (more wide words keep harmless ones urgent: "a picture", "in bed"; "Every day, my sister..." and "Also, my sister..." stay urgent; "Mr. Smith and my sister" caught by luck; a no-space or "..." sentence end stays urgent; a flag without a report would fall through) | The words added; ages read on the raw text, with "yo", "yr", "yrs" stuck on; "older" not counted as the sibling's kind; 11 tests. All still 0 of 1,264 in the rules diff. After two rounds, what's left is the owner's: the nits stay as safe-way false alarms, listed in the pull request. A danger word list can't be complete: a missed one still reaches the teacher and the big helper reads it |
| Scan | Claude Security "scan changes" (low) at e3232ae: 8 files, 607 lines | 0 findings, verified (one researcher, no candidates for the panel) | Nothing to fix |

## The owner's OKs

- Start: "Plan the word-list false alarms fix" (Dec 13).
- Plan, and calls (i), (ii), (iii): "Yes, all recommended" (Dec 13): design B; brothers and sisters only (step and half); cousins out; the online rule left alone.
- Security scan: "Scan the false-alarms fix, I understand it may take a while and use tokens" (Dec 13).
