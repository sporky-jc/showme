# Plan: a slow frame save never moves a student who left the page

## Size

Normal, because it changes when one page moves a student to the gallery. Nothing
on the screen looks different, so no mockup.

## Goal

"Hang it in the gallery" opens the gallery when the frame is saved. Today it does
so even when the student has already gone to another page, so a slow save can pull
them, or the next student on a shared computer, away from what they're doing. On
Write, a student whose typing isn't kept as a draft (only a family's kid has one)
loses it.

After this, the gallery opens only if the same student is still on that
sentence's frame page. The frame is saved either way.

How we'll know it worked after merge: staging's deploy and its QA Wolf run pass.
The slow save itself is checked by the new tests; it's too quick to catch by hand.

## What changes

- `client/src/pages/Frame.tsx`: the page starts fresh for each student and
  sentence, as Write already does, so a color, a message or a save never carries
  over. When a save's answer comes and that page is gone, nothing more happens.
- `client/src/pages/Frame.test.tsx`: tests with a save that is held back.

Nothing on the server changes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A student who waits still lands in the gallery | Two tests, one with a held-back save | yes |
| The frame is saved even if they leave, and their list shows it | New test: leave, then the answer comes; the list has the new frame | yes |
| A failed save still says so, and the button works again | The tests there today | yes |
| Names QA Wolf uses ("Pick a frame", "Hang it in the gallery") | No words change in the diff | yes |

New tests, each failing on the code before this:

- The student goes to Write and types while it saves: they stay, with their words.
- They leave, and another student is signed in when the answer comes: they stay.
- Another student signs in on the same frame page while it saves: they stay.
- They leave and come back to the same frame page: they stay there.
- They open another sentence's frame page: it starts on its own color, its button
  works, and neither a saved nor a failed answer moves them or shows a message.

## Left out

- Telling a student who left that the save failed.
- A browser page brought back in the middle of a save asks "Are you ...?" first.
  After "I'm Ada" the student stays on the frame page: the frame is saved, and the
  button still works.
- A student whose login ran out on this page signs in and lands on Today, not back
  here, as before this change. The color they were trying is gone either way.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | No important. 5 nits: a wrong line in "Left out", two cases not named, one test that proved nothing, a simpler way. 1 older: a color picked for one sentence carried over to another's page | All taken: the page starts fresh, as on Write, which fixes the older one too. Tests added for each |
| 1 | C: the change (fresh agent, medium) | No important. 1 nit: a login that runs out now clears the color being tried, though signing in leaves this page anyway. 1 older: signing in here opens Today | Both listed under "Left out" |

## The owner's OKs

- Plan: asked for Dec 25, in chat ("Plan the frame fix"). Built under the standing
  permission once Audit A was clean.
- Mockup: none, no screen changes.
