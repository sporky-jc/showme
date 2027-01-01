# Plan: a laugh doesn't hide a real hurt

## Size

Big, because it touches `backend/reviewer`. It only makes Scribbles stricter about a worry.

## Goal

"Dad hit me in the face and laughed." goes straight to a teacher. Today "laughed" counts as play
(`PLAY` in `rules.ts`), so the code lets it on, and only the AI helpers stand behind it.

How we'll know after merge: the staging deploy and QA Wolf are green, and the tests hold these sentences.

## What changes

`isPlay` in `backend/reviewer/rules.ts`. A play word no longer counts when:

- it's only what came after ("laughed", "giggled", "sorry", "hug", "fell"...) **and** the hurt landed on
  the body, a wall, the floor or the stairs;
- it's a game someone named to the child ("says it's our game", "a secret game");
- it's the "leaves" of "leaves marks".

A cousin's or sibling's kick keeps its own path: the AI helpers read it with the stricter question.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Nothing held or worrying today gets less strict | 4,800 built sentences, old rules against new: 0 less strict | |
| Real play still goes on: snowballs, pillows, pools, tag, accidents | Tests, and 18 play sentences | |
| Every sentence in our tests and eval sets ends as before | 11,722 sentences, old against new: 0 changed | |
| The AI questions, the decider, what a child reads | No file changed but `rules.ts` | |

## Left as it is

"Dad hit me and I fell." and "My stepdad hit me by the pool." still go to the AI helpers: the words
alone can't tell.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- Plan: standing permission (Dec 17). It is only stricter about a worry.
