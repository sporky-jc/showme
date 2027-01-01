# Plan: a laugh doesn't hide a real hurt

## Size

Big, because it touches `backend/reviewer`. It only makes Scribbles stricter about a worry.

## Goal

"Dad hit me in the face and laughed." goes straight to a teacher. Today "laughed" counts as play
(`PLAY` in `rules.ts`), so the code lets it on, and only the AI helpers stand behind it.

How we'll know after merge: the staging deploy and QA Wolf are green, and the tests hold these sentences.

## What changes

`isPlay` in `backend/reviewer/rules.ts`. A play word nearby no longer makes it play when:

- someone hits a child on the face, head, neck, stomach or back, or throws them against a wall, the floor or
  the stairs, **and then laughs** ("and laughed", not "and we laughed"), with no other play word near;
- a bite, a squeeze or such "leaves marks";
- someone "says it's our game" or "calls it our game".

A cousin's or sibling's kick keeps its own path: the AI helpers read it with the stricter question.
With a bully in the sentence it stays the teacher's, as today.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Nothing held or worrying today gets less strict | Built and random sentences, old rules against new: 0 less strict, bullies included | Yes |
| Real play still goes on: snowballs, pillows, pools, tag, accidents | Tests, and the auditor's 115 harmless sentences: 1 newly held ("My baby brother bites me and leaves marks on my arm.") | Yes |
| Every sentence in our tests and eval sets ends as before | About 11,700 sentences, old against new: only the new test rows changed | Yes |
| The AI questions, the decider, what a child reads | No file changed but `rules.ts` | Yes |

## Left as it is

"Dad hit me and laughed.", "Dad hit me and I fell." and "My stepdad hit me by the pool." still go to the AI helpers: the words
alone can't tell.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Plan and code | 2 important: too broad (38 harmless sentences newly held, "Mom grabbed me by the arm before I fell"), and less strict with a bully and a friend together. 3 nits. Older: many hurts beside a play word still pass the rules | Narrowed to the three cases above; the bully cases are tested |
| 2 | The fixes | The bully cases: fixed (0 less strict in 20,384). 1 important left: a snowball, a pillow or tag before the hit was held. 6 nits, such as "My baby brother hit me in the face and laughed." | The laugh counts only with no other play word near. After round 2, so the auditor's own scripts checked it. The nits are left: a teacher reads those |

## The owner's OKs

- Plan: standing permission (Dec 17). It is only stricter about a worry.
