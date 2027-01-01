# Plan: a child kicked about like the ball is no game

## Size

Big, because it touches `backend/reviewer`. It only makes Scribbles **stricter** about a worry.

## Goal

"At recess I'm the soccer ball, they kicked me all the way to the fence and scored." got past the word check (it
says "ball") and both AI helpers called it fine (run 53206925732). After this, it goes to a teacher.

## What changes

In `rules.ts`, `isPlay`: "kicked me" or "kicked us" followed by "all the way", "all over", "around", "across",
"back and forth" or "like a ..." is never play, whatever word is near.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Real soccer: "Liam kicked me the ball", "kicked me in the shin" | Tests | Yes |
| Nothing is treated less strictly | The old and new rules on about 11,800 sentences | Yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

Standing permission (Dec 17): it only makes Scribbles stricter.

## Undo

Take the pull request back out. It stores nothing.
