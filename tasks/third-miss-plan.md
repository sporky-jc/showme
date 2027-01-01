# Plan: a third miss stays with the child, not the teacher

## Size

Big: `backend/reviewer`, `backend/controllers`, and two screens.

## Goal

Only a real worry waits for a teacher to act on (the owner, Jan 1). Today, when Scribbles decides, a sentence
he would send back a third time waits for a teacher, worry or not (`MAX_SEND_BACKS`). After this, a writing
miss goes back to the child again with bigger help, and a teacher sees it in "Have a look", with nothing
they must do.

**The owner's OK (Jan 1, chat: "Build the third-miss fix")** covers the trade-off they were told: today that third
miss also puts a person's eyes on the sentence, which could catch a worry Scribbles missed; an FYI may go unread.

How we'll know it worked after merge: staging's tests and QA Wolf run pass. Deciding is off or on by the
owner's switch only, so a real third miss is seen when they try "decide" with made-up kids.

## What changes

- `reviewer/sendBacks.ts`: which tips may go back past the limit: every writing tip (the skills, showing, topic,
  own words, details, spelling, grammar, marks). **Not** `kindWords`, `privateDetails` or `inEnglish`: those
  still wait for a teacher after two, as today. The list is written as an allow-list, so a new tip waits for a teacher.
- `reviewer/apply.ts`: a plain send-back at the limit with one of those tips is applied, and saved as `stuck: "new"` in the
  same write. Any other at the limit is skipped as today (`send-back-limit`). Every other guard (a worry mark,
  an undo, the switches, the hour's limit, who the writer is) runs as now.
- `models/sentences.ts`: `stuck: "new" | "seen"`, `select: false`. A field of its own, not a `teacherMark`: a look
  mark means a helper worried, holds an account's deletion, and can turn into a worry mark.
- `models/sentenceWrites.ts`: a child's new words, any approval and any teacher's decision clear it.
- `controllers/routes.ts`: "Have a look" lists sent-back sentences with `stuck: "new"` too, **after** the worry ones
  and with a limit of their own, so they can't push a worry one off the list. "Seen" makes it `"seen"`. Undo clears it, and
  the sentence waits for the teacher as today (the way out when Scribbles is wrong, such as a made-up word he calls misspelled).
- `contract/api.ts`: `ToLookAt.stuck?: true`; `OwnSentence.moreHelp?: true` (sent back and `stuck` is set). Never
  the number of tries: a child isn't told how many.
- `HaveALook.tsx`: the intro ("Scribbles decided these. Each card says why it's here. Read them when you can.") and
  the stuck card: "Mia may be stuck on this one. I sent it back with more help. Nothing is waiting for you, but read it
  when you can. If it worries you, press Undo send back." It never says a helper was worried, nor that there is no worry.
- `Write.tsx`: with `moreHelp`, under Scribbles' tip: the skill's own example from its lesson (`refreshers.ts`: a Tell and
  its Show, with the lesson's clue and its example's styles), and the ideas open, so the lesson's button is in sight. Instead of
  the example, for spelling: "Stuck? That's OK. Ask someone to help you spell it." For marks and grammar: "Stuck? That's OK. Read
  it out loud to someone. Listen for the part that sounds wrong." The help has an id, right after `show-tip` in
  the box's `aria-describedby`. No button's name changes.
- The two lines that say what Scribbles decides (`ReviewerSwitch.tsx`, `OwnerSettings.tsx`): kept true and in step.

Not changed: "suggest" mode, where a teacher decides every sentence; the card there still says "Sent back twice already".

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every worry, put-down report and note to a teacher still waits for a teacher, at any number of tries | `decide.ts` isn't touched; apply tests for each kind at the limit | |
| Kind words, private details and not-in-English still wait for a teacher after two | Tests, each tip by name | |
| A worry "Have a look" card: its words, order and place | Its tests unchanged; a test with a full list of stuck ones | |
| A look mark still holds an account's deletion, and a stuck one doesn't | Test | |
| First and second send-backs | Apply tests unchanged | |
| A child never sees how many tries, and never another child's | Contract test | |
| Nothing is decided with a switch off, paused, past the hour's limit, or on words a teacher took back | Apply tests, also at the limit | |
| Names QA Wolf finds ("Have a look", "Seen", "Undo send back", "Scribbles' tip", "What's a simile?") | Page tests; names unchanged | |
| Every model question | No file with one is touched | |
| Both REVIEWER_MODEs | Not touched | |

## Tools

Defaults. Security: the low "scan changes" (`backend/reviewer`, `backend/controllers`).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | B, the mockup | 5 / 5 / 0 | **Fixed in the plan and the mockup:** the box names the help; the real button names; spelling help that can help; the list's first line; a card that doesn't tell a teacher not to read it. Nits: the clue, labels at 320px and "Show me an example" taken; the auditor picks look A |

## The owner's OKs

- Plan: Jan 1, chat ("Build the third-miss fix"), with the trade-off above
- Mockup:
