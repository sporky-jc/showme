# Plan: the 115 new Tells in the app

Follows `tasks/tell-library-plan.md` (words and pictures, both approved) and
replaces Tasks 7 to 9 in `tasks/todo.md` with something smaller.

## Size

Big: over 300 changed lines, and it touches `backend/reviewer`. Three pull
requests, in order, each with its own checks.

## Goal

A student who finishes one Tell gets the next of 150, from easy to hard,
instead of stopping after 35. Nothing anyone has written moves or changes.

How we'll know it worked: on staging a new student starts with the same seven
Tells as today, meets the first new one at number 11, and a student who has
written all 35 gets a new Tell instead of "All done".

## The idea: one road

Today "next" means "highest day + 1". Instead: **the next Tell is the first one
on the list the student hasn't written for.** `GET /` already sends the list
in order, so the list's order is the road: beginner (1 to 50), intermediate (51
to 100), advanced (101 to 150). The order is `tasks/tell-library/order.md`.

The quiz, later, only has to choose where on the road a student starts. So no
`path` on the profile, and no new API, until something needs one.

How the order was made:
- The first seven are Classic's first seven, unchanged.
- Senses first; similes start at 11, sound words at 16, alliteration at 55,
  hyperbole at 62, personification at 65, metaphor at 105, allusion at 123. No
  technique but the senses comes twice in a row.
- Tells that are alike (crowds, storms, dogs, lost games) are at least five apart,
  but for two school ones, three apart (85 and 88).

## Pull request 1: the website follows the list (still 35 Tells)

- `days.ts`: `nextTell(sentences, tells)` replaces `nextDay`. Today, Write and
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
  date: an edit resets the date. The server sorts the list by `_id`, which it
  doesn't promise today. The same as today for a student with no gaps.
- For a student with a gap: they get the Tell they missed, and "Sentence N" and
  the "Edit" names on My sentences change. Say so in the pull request, for QA
  Wolf.

## Pull request 2: Scribbles and the two new asks

No Tell has asked for a sound word or alliteration before.

- **The question his models get does not change, not by one letter.** The same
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

## Must not change

| Must not change | How it's checked |
|---|---|
| Every sentence already written: its Tell, picture and place in the gallery | The pinned test; Gallery before and after |
| Classic's 35 ids and words | The pinned test |
| A new student's first seven Tells | A test |
| One sentence per student per Tell | The server's rule isn't touched; its tests |
| An old tab on the new list, and the new website on an old list | Tests for both. (An old tab still counts days, so it ends at 35.) |
| Names QA Wolf uses: "Your next Tell", "Start showing", "All done", "Now show it" | Not in the diff; look for a flow that needs a finished student |
| What Scribbles does about a worry or unkind words | `rules.ts` not in the diff, and the models' questions the same to the letter (a test) |

## Risks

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

The quiz; showing a level's name to kids; a teacher changing where a student is;
AI pictures of students' sentences; production.

## Questions for the owner

1. **One road for all 150, easy to hard?** Recommended: yes. The quiz later picks
   the starting point.
2. **Students already part way: carry on along the new road?** Recommended: yes.
   Nothing they wrote moves; their next Tell is the first one they haven't done,
   which for some is an easier one. The other way: they finish the 35 first.
3. **Show kids "Beginner"?** Recommended: no. A 7th grader may feel put down by
   it, and nothing needs it before the quiz.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 6 / 7 / 2 | **Important, all fixed in the plan:** a wrong claim about the saved list; the Tell changing while a student types; a new line in the models' question could change worry handling, so the question stays the same; the fair test can't measure the new asks, so say so and measure before production; the code's check passes too easily; `key` keeps Classic's numbers. **Nits:** all taken: wording of the asks, how "Sentence N" is counted, old titles, unsent words, the test in `mypage.test.ts`, alike Tells moved apart. **Older:** the list's order from the server (fixed here); pictures in an old tab (listed under Risks). |
| A2 | Same agent, fixes only | 1 / 3 / 0 | 5 of the 6 closed. **Important, fixed:** hold the Tell from when the page first shows it, not the first key press. **Nits:** all taken. |

## The owner's OKs

- "Plan the new sentences": Dec 27, in chat
