# Plan: the redesigned Scribbles in all nine films

## Size

Normal, because it changes how all nine films look. No app code changes: only
the films' web copies and posters.

## Goal

The films show the same 3D Scribbles as the app. The ground (his shadow and
the coral line under him) stays on the floor while he hops, leans and walks.

How we'll know it worked after merge: the films on staging show the 3D
Scribbles, and QA Wolf's staging run passes.

## What changes

- `showme-films`: one shared `scribbles/` folder (the app's own model, bundled,
  and one file that acts out each line). Each film's flat drawing is taken out
  and that folder is used in its place. New MP4s and posters.
- `client/public/films/<name>/`: nine new web copies, `poster.jpg` and
  `poster-small.jpg`. Captions stay.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Voice, music, captions | the sound track is copied; its checksum matches the old film's | |
| Length and number of frames | `ffprobe` old and new | |
| Everything on the page but him and his ground | old and new frames compared outside his area | |
| What he acts out, and when | his mood times are the same lines as before; a look at every mood | |
| File size: under 8 MB each | `ls` | |

## Tools

Defaults. Films are drawn in code, so no new voice, music or paid tool.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C (5 reviewers and 5 checkers, all nine films frame by frame, and the code) | 0 / 16 / 5 | All nits fixed but one: his shadow follows a sideways step, as it should. Boot prints now follow him. Four older ones left |
| 2 | C (2 reviewers on the films, 1 on code and files) | 0 / 4 / 3 | Nits fixed; one older (a cut-off burst) fixed too |

## The owner's OKs

- Ask: Dec 26, in chat ("how about the films?")
- Before and after page: waiting
