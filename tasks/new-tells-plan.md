# Plan: 150 Tells, three sets and a starting quiz

Follows `tasks/tell-library-plan.md` (words and pictures, both approved) and
replaces Tasks 7 to 11 in `tasks/todo.md` with something smaller.

## Size

Big: over 300 changed lines, and it touches `backend/reviewer`. Six pull
requests, in order, each with its own checks. The screens (4 to 6) need the
owner's pick of a mock-up first.

## Goal

A student who finishes one Tell gets the next of 150, from easy to hard,
instead of stopping after 35. A new student starts at the set that fits them:
a short quiz suggests one, and they (or a parent) can pick another at any time.
Nothing anyone has written moves or changes.

How we'll know it worked: on staging a new student starts with the same seven
Tells as today, meets the first new one at number 11, and a student who has
written all 35 gets a new Tell instead of "All done".

## The idea: one road

Today "next" means "highest day + 1". Instead: **the next Tell is the first one
on the list the student hasn't written for.** `GET /` already sends the list
in order, so the list's order is the road: beginner (1 to 50), intermediate (51
to 100), advanced (101 to 150). The order is `tasks/tell-library/order.md`.

## The three sets, and where a student starts

| For grown-ups | Kids see | Grades | On the list | What is new in it |
|---|---|---|---|---|
| Beginner | Starter | 4 to 6 | 1 to 50 | senses, similes, sound words |
| Intermediate | Stretch | 5 to 7 | 51 to 100 | alliteration, hyperbole, personification |
| Advanced | Leap | 6 to 7 | 101 to 150 | metaphor, allusion, feelings under the surface |

- One new thing is saved for a student: `startSet` (beginner, intermediate or
  advanced; none = never chosen).
- The next Tell is the first one they haven't written **from the start of their
  set on**. After a set comes the next one. After 150, they are offered the
  earlier Tells they jumped over, and "All done" only when nothing is left.
- Changing set only moves the starting place. Nothing written is lost.
- The set's name on screen comes from the **next Tell's** level, not from
  `startSet`: a student who began at Starter and is on Tell 75 is in Stretch.
  A set with nothing left to write says "All done" on the pick page, in plain
  words, not a button.
- Never chosen, but has written something (everyone here today): no quiz pops
  up; they carry on as Beginner and can change. The server sends `null` for never
  chosen. No `startSet` at all means an old server: no quiz card.

How the order was made:
- The first seven are Classic's first seven, unchanged.
- Senses first; similes start at 11, sound words at 16, alliteration at 55,
  hyperbole at 62, personification at 65, metaphor at 105, allusion at 123. No
  technique but the senses comes twice in a row.
- Tells that are alike (crowds, storms, dogs, lost games) are at least five apart,
  but for two school ones, three apart (85 and 88).

## Pull request 1: the website follows the list (still 35 Tells)

- `tells.ts`: `nextTell(sentences, tells)` replaces `nextDay` (`days.ts` goes). Today, Write and
  My sentences use it. A Tell counts as written when a sentence has its id as
  title, or (an old sentence with another title) has its words, with or without
  the "(Use a Simile)" part.
- **The Tell must not change under a student who is typing.** The saved list
  shows first, and the fresh one (`App.tsx` asks for it each time the site opens)
  can land later. Harmless while Tells were only added at the end; not once the
  order changes. Write holds the Tell's id from the moment
  the page first shows it, not from Send. (The first key press is too late: kept
  words are already in the box, and a refresher may be open.)
  Tests: a new list lands in the middle of a sentence, over kept words, and with
  a refresher open.
- "Sentence 7" on My sentences and Write comes from the day in the title, and new
  Tells have no day. The number becomes the sentence's place among the student's
  own, worked out before the page turns the list around and splits it. Not by
  date: an edit resets the date. The server's list comes in that order
  today without promising it; the promise (a sort by `_id`) goes in pull request 4,
  which needs the security scan anyway. The same as today for a student with no gaps.
- For a student with a gap: they get the Tell they missed, and "Sentence N" and
  the "Edit" names on My sentences change. Say so in the pull request, for QA
  Wolf.

## Pull request 2: Scribbles and the two new asks

No Tell has asked for a sound word or alliteration before.

- **The question his models get does not change, not by one letter.** (Changed
  later, on Dec 28: the owner asked for both skills to be explained, with a test
  before and after: `tasks/model-test-plan.md`.) The same
  answer also says whether a sentence is worrying or unkind, so a new line about
  sound words could move that. The models already see the ask in the Tell:
  "(Use Alliteration)". A test pins the question's fingerprint before and after,
  which also means no waiting sentence is asked about again.
- A child who misses the ask gets the "compare" tip today, which is wrong here.
  Two new tips, one for each, picked by the code and left out of the lists the
  models read (that is what keeps the question the same). They do go in
  `TIP_IDS`, or the database would refuse them, so the models get a list of their
  own (`prompt.ts`, `contract.ts`). The test pins `REVIEW_INSTRUCTIONS` and
  `ANSWER_SCHEMA` too.
- `techniques.ts` says "yes, it's there" too easily, and overrules the models:
  "Wow, the eggs turned golden." passes as a sound word, and "He had his hat on."
  as alliteration. Leave out words that are mostly something else (wow, yay,
  drop, ring) and small words (he, had). A miss only means a model judges.
  `soundWords.ts` stays as it is, since spelling uses it.
- 20 practice sentences for each ask, for the code's own check now. How well the
  models judge these two is **not measured** by this: that is run with the free
  models on the owner's machine before any promote to production.
- `backend/reviewer` changes, so: the low "scan changes".

## Pull request 3: the 115 Tells and their pictures

- `tellList.ts`: the 115 added and the list put in road order. Each new Tell's
  words end with its ask, like Classic's: "(Use a Simile)", "(Use Alliteration)",
  "(Use Onomatopoeia)". One word each: the website only knows how to hide those.
- `key`: Classic keeps 1 to 35 and the new ones are 36 to 150, whatever the order.
  The reviewer's practice set finds Tells by it (`eval/score.ts`).
- The test that pins Classic keeps every id and its words, but no longer its
  place. New ones: all 150 ids once, in the order of `order.json`; no two Tells
  with the same words (Scribbles finds the technique by the words).
- `sampleData.ts` and a test in `mypage.test.ts` find a Tell by its place
  (`tellList[day - 1]`, `day${tellList.length}`): by id instead.
- Pictures: 115 JPGs (about 10 MB) in `client/public/sentenceimages/`, the
  small copies, and their focus spots. A student downloads only the one they
  see. `tasks/tell-library/pictures/` then goes, as the app has them.
- The names of 230 small copies go into the website's code. Limit: 10 KB more
  after gzip. Over that, they load with the page that needs them.

## Pull request 4: sets, and changing them

- `level` on each Tell in the list; `startSet` on the profile. `GET /Login`
  sends it; `PUT /Login/set` saves it for the signed-in student only, with its
  own per-minute limit. It says who it is from and is refused if someone else is
  signed in now, like a sentence (`fromSignedIn`): on a shared device a choice
  must not land on a brother or sister.
- Today and Write wait for `session.checked` before they choose the Tell, or a
  quick reload could hold the wrong one. If that check failed they say "Try
  again", rather than guess Starter.
- `GET /MyPage` sorts by `_id` (see pull request 1).
- The set isn't kept in the browser's saved copy (`persistConfig.ts`).
- Test logins always get Beginner, unless a test asks for a new student, as
  `seenRefreshers` does. So most QA Wolf flows never meet the quiz card.
- A page to pick a set: three big buttons, each with its name, one line on what
  is in it, and one Tell from it with its picture. Kids see no grades. It says a
  half-written sentence is kept until its Tell comes back. Reached from Today
  ("Change my set"). A failed save says so, with "Try again".
- Today says which set: "Stretch".
- Both Privacy pages (`Privacy.tsx`, `privacyGoogle.tsx`) say we keep which set a
  kid is on. In this pull request, as
  this is where we start keeping it.

## Pull request 5: the starting quiz

- **When:** a new student's first visit to Today, before their first Tell. A
  card: "Find your starting place", with "Take the quiz" and "Pick for myself".
  Offered, never forced: "Your next Tell" and "Start showing" stay under it.
  Writing without picking means Beginner.
- **Six questions at most, about two minutes.** No timer, no score. Each has
  three answers and "I'm not sure", so nobody has to guess.
  - Part 1 (showing, senses, simile): leaving Beginner needs the showing question
    right, as that is what the app is for, plus one more. If not, the quiz stops
    there, after 3 questions. So it never says "1 of 6".
  - Part 2 (hyperbole, personification, alliteration): all 3 right means
    Advanced; else Intermediate.
  - Why no metaphor or allusion question: Advanced teaches those, and there is
    no higher set to send someone to.
  - Pure guessing reaches Advanced about 1 time in 100.
- **The result is a suggestion:** "Try Stretch first", what they will practice (never
  what they missed), and one Tell from each set side by side, so they can choose
  by the work itself. "Start with Stretch" or "Pick a different set".
- Focus moves to each new question and to the result; saves are announced.
- The questions are new ones, not the refreshers', which a student meets soon
  after. Kept as data, like the refreshers.
- **Answers and scores are never saved or sent.** Only the set is.
- The words are in `tasks/start-quiz.json`.
- "Take the quiz again" is on the page that changes sets.

## Pull request 6: parents can change it

- My kids: each kid's card shows "Set: Stretch (Intermediate, grades 5 to 7)", so
  parent and kid use the same word, or "Not picked yet", and a
  "Change set" button. Only for a grown-up's own kids, checked by the server like
  the rest of My kids. The server works out the set from the kid's next Tell, as
  Today does, since My kids holds none of their sentences; "Not picked yet" only
  when nothing is picked and nothing is written. The newest choice wins, whoever made it. If a parent
  picks before the kid's first visit, the kid never meets the quiz card.

## Must not change

| Must not change | How it's checked |
|---|---|
| Every sentence already written: its Tell, picture and place in the gallery | The pinned test; Gallery before and after |
| Classic's 35 ids and words | The pinned test |
| The first seven Tells of Beginner | A test |
| One sentence per student per Tell | The server's rule isn't touched; its tests |
| An old tab on the new list, and the new website on an old list | Tests for both. (An old tab still counts days, so it ends at 35.) |
| An old server that doesn't send `startSet` | Same as Beginner, and no quiz card; a test |
| Names QA Wolf uses: "Your next Tell", "Start showing", "All done", "Now show it" | Not in the diff; look for a flow that needs a finished student |
| What Scribbles does about a worry or unkind words | `rules.ts` not in the diff, and the models' questions the same to the letter (a test) |

## Risks

- **A QA Wolf flow for a brand-new student** meets the quiz card. Pull request 5
  says so.
- **A gallery open in an old tab** shows no picture for a Tell it doesn't know,
  until the page is opened again. As today.
- **Full names in allusions.** "Sherlock Holmes" can be held as a personal
  detail (`tell-library-plan.md`, A1). Nine Tells ask for an allusion, the first
  at 123. It errs on the safe side: a teacher sees it. Its own task, later.
- A preview uses staging's server, so pull request 3's new Tells can't be seen
  on its preview. They are checked on a local run, then on staging.
- The website and server go live minutes apart. If the server is first, a new
  picture is missing until the website lands. On staging only, for minutes.

## Not in this change

A teacher changing a student's set; moving a student by itself (a gentle "Too
easy? Too hard?" after three sentences in a set could come later); AI pictures of students' sentences; production.

## The owner's answers (Dec 27)

A starting quiz (sense words, kinds of figurative language, multiple choice)
that recommends a set; skip it and pick one instead; change it later, a parent
too. Beginner is grades 4 to 6, Intermediate 5 to 7, Advanced 6 to 7.

## Questions for the owner (all three answered: as recommended)

1. **Do kids see "Starter, Stretch, Leap" instead of "Beginner..."?**
   Recommended: yes, with no grades. Grown-ups see Beginner and the grades.
2. **Can a kid change their own set, or only a parent?** Recommended: both.
   Students who sign in with Google have no parent in the app.
3. **The six questions:** are the words right?

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 6 / 7 / 2 | **Important, all fixed in the plan:** a wrong claim about the saved list; the Tell changing while a student types; a new line in the models' question could change worry handling, so the question stays the same; the fair test can't measure the new asks, so say so and measure before production; the code's check passes too easily; `key` keeps Classic's numbers. **Nits:** all taken: wording of the asks, how "Sentence N" is counted, old titles, unsent words, the test in `mypage.test.ts`, alike Tells moved apart. **Older:** the list's order from the server (fixed here); pictures in an old tab (listed under Risks). |
| A2 | Same agent, fixes only | 1 / 3 / 0 | 5 of the 6 closed. **Important, fixed:** hold the Tell from when the page first shows it, not the first key press. **Nits:** all taken. |
| A1, sets and quiz | New fresh agent | 7 / 6 / 1 | **Important, all fixed in the plan:** never chosen and old server looked the same; a choice could land on a sibling; the set's name was wrong for a student who moved on; skipping and failed saves weren't said; a reload could hold the wrong Tell; test logins; the quiz reused a refresher's answer and let a student skip Beginner without knowing showing. **Nits:** all taken. **Better ideas:** 3 of 4 taken, 1 for later. **Older:** marking a refresher seen can land on a sibling too: its own small fix. |
| A2, sets and quiz | Same agent, fixes only | 1 / 4 / 0 | 6 of the 7 closed. **Important, fixed in the plan:** My kids can't work out a kid's set by itself, so the server does. **Nits:** "Try again" when the login check fails, and "All done" is no button: taken. Two on the quiz's words (the right answers are now often the shortest; animals get hungry too): the words stay as the owner approved them. |
| C1, pull request 1 | Fresh agent | 0 / 3 / 1 | Nits: a test for "all done, then a new list" added; unsent words for a later Tell wait until it comes up (said in the pull request); a loose comment in `routes.ts` goes with pull request 4. **Older:** an edit of one of two old sentences for the same day shows it twice until the list reloads. |
| C1, pull request 2 | Fresh agent | 2 / 4 / 0 | **Important, both fixed:** the code said yes to misses: "He's happy he's home." and "The giant girl giggled." (alliteration), "a buzz cut" (sound). **Nits:** practice sentences and the two tips' road through `decide()` added. One stays: on these two asks a sentence the code can't match may go back with the tip before the second model's "unkind" is read, as on the other techniques. |
| C2, pull request 2 | Same agent, fixes only | 1 / 3 / 0 | **Important, fixed:** a shout at the end of a sentence counted ("The bees didn't buzz!"); now only a shout that comes first. **Nits:** most taken; names like "Sean" and "Jose" stay. All its sentences are tests now. This last fix was checked by those tests, not by a third round. |
| C1, pull request 3 | Fresh agent | 1 / 5 / 1 | **Important, fixed:** "My little sister won the arm wrestling match." is left out for now: "My sister beat my dad" is held as a worry. The rule stays as strict as it was; the owner picks new words. **Nits:** real answers added to the test, comments put right. Later: `TELL_COMMON` in `rules.ts` was tuned to the old 35. **Older:** full names in allusions (Risks). |
| C1, pull request 4 | Fresh agent | 1 / 7 / 0 | **Important, fixed:** "You picked Leap" came back after Back or a reload, and could greet a brother or sister. **Nits fixed:** a saved list from before sets is not used, a late failed check no longer hides a ready page, a paused family is told so, signing in again stays on the sets page, waiting buttons look dim, and the buttons say "Start with Leap". Left: "Try again" loses the keyboard's place while it loads, as on every page. |
| C2, pull request 4 | Same agent, fixes only | 0 / 1 / 0 | All closed. **Nit, fixed in pull request 5:** a slow save no longer pulls a student back from another page. |
| C1, pull request 5 | Fresh agent | 1 / 6 / 0 | **Important, fixed:** a double tap on an answer also answered the next question; presses in the first 0.4 seconds are now ignored. **Nits fixed:** no quiz card for a teacher, nobody is sent to a set they finished, long words wrap in big text, and a screen reader hears the snake sentence and "Just three more". Left on purpose: a reload starts the quiz again, as no answer is saved. |
| C2, pull request 5 | Same agent, fixes only | 0 / 2 / 0 | All closed, double taps tried in a real browser. **Nits, left:** two small gaps in tests; a suggested set they are already in says "You are here", with no button. |
| C1, pull request 6 | Fresh agent | 2 / 6 / 0 | **Important, fixed:** picking a set the kid has finished said one thing and showed another; and no test caught a server that ignored what the kid wrote. **Nits fixed:** a kid being removed is refused, and tested. Left: with two cards open the choices share names (each group says whose it is). |
| C2, pull request 6 | Same agent, fixes only | 1 / 1 / 0 | Both of round 1's closed. **Important, fixed:** the new line "has written every Starter sentence" could go stale after the kid changed sets; it now shows only while the answer to that pick still holds, and a test covers it. (That last fix was checked by tests only.) |
| C1, the 150th Tell | Fresh agent | 0 / 3 / 2 | The arm wrestling Tell is now "My little sister thinks she is a superhero." **Nits, all fixed:** the picture's crop, the library's README, this row. **Older:** a hero's everyday name ("Peter Parker", "Clark Kent") and "I am Iron Man" are held as a personal detail (Risks); "beat my dad" is still held as a worry, on purpose. |

## The owner's OKs

- "Plan the new sentences": Dec 27, in chat
- "Build as recommended" (all six pull requests and the three answers above): Dec 27,
  in chat
- "Use the superhero one" (the 150th Tell's words): Dec 27, in chat
