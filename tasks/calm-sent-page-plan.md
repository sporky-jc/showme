# Plan: calmer words after a sentence is sent

## Size

Big, because it's about kids' safety: what a kid reads right after sending a
sentence that may tell of being hurt. The change itself is a few words in two
page files. Nothing in `backend/` changes.

## Goal

After a kid sends a sentence, the sent page and Today no longer promise to put
it in the gallery. Today both the sent page (Write) and Today say "Come back later! Once Scribbles
approves it, it will appear in the Show ME gallery." To a kid who just wrote
that someone hurts them, that says "everyone will see this".

How we'll know it worked after merge: on staging, as a test student, send an
ordinary sentence and a hurt one. Both pages show the new words, the same for
both, and the QA Wolf staging run passes.

## One version for everyone, not only for hurt sentences

The website's check (`mayTellOfHarm`) says yes too often on purpose. Measured
Dec 24 on the repo's samples: yes for 22 of 23 good sentences, 21 of 35 "try
again" ones, 27 of 27 unsafe ones and 88 of 88 held-out hurt ones. A second
version would show for nearly every good sentence, and the gallery promise
mostly for weak ones. It could also miss a hurt sentence, or hint that one was
picked out. One version does neither.

## What changes

- `client/src/pages/Write.tsx`, the line under the heading while a sentence
  waits: the new words.
- `client/src/pages/Today.tsx`, the line over My sentences while one waits:
  the same promise goes, with words that fit there.
- Their tests, first. One more: a hurt sentence and an ordinary one get
  the same page, but for the sentence itself.
- The words, for the owner to pick from the mockup:
  - **A.** Sent: "Thank you for writing this. You can come back later and
    look in My sentences." Today: "You can come back later and look again."
  - **B (recommended).** A, and on the sent page only: "Need to talk about
    something? Find a grown-up you trust."
  - Neither says Scribbles will answer: a worrying sentence goes to a teacher
    and may say "Scribbles is checking…" for a while (A1).
- What kids lose: this line was the only one after sending that says approved
  sentences go in the gallery. Welcome and About still say it.
- The sent page's heading gets `aria-describedby` for the words under it, so a
  screen reader that lands on the heading reads them too (B1).
- If B: a small gap between its two lines, in `client/src/theme/paper.css` (B1).
- His nod stays: 0.6 s, once, "got it". It isn't a cheer.

Not in this change: his cheer on Today for another sentence that was approved
while a hurt one waits; the redo line; who is told about a worry; the
frame page's own line for a waiting sentence (`Frame.tsx:78`, older).

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| What the review flags, holds or tells a teacher | no diff in `backend/` | Dec 24 |
| The heading "Scribbles is checking!", "Scribbles is checking…", "Back home", "My sentences" (QA Wolf uses names) | existing tests: only the old gallery line in them changes | Dec 24 |
| The words for a sentence already approved or sent back | existing tests: only the two that check the old line is absent change, to look for the new one (A2) | Dec 24 |
| Focus moves to the heading after sending | same test: only the old gallery line changes | Dec 24 |
| Nothing hints that a sentence was picked out | new tests, Write and Today: everything but the sentence itself is the same for both | Dec 24 |
| No promise that isn't true (no "your teacher", no time) | Audit A; the Write and Today tests check the old line is gone | Dec 24 |
| Layout on a phone, a wide screen and 200% text | a look at the page | Dec 24 |

QA Wolf: flows may look for the old line. Ask QA Wolf's agent which do before
the merge, and list the change in the pull request.
Its answer, Dec 24: no flow or shared file looks for the old line.

## Tools

| Job | Tool |
|---|---|
| Security scan | not needed: no path CLAUDE.md lists |
| The rest | defaults |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | A: the plan (fresh agent) | 1 important ("see what Scribbles says" may never come true for a hurt sentence) / 4 nits (two "unedited" claims; what `wording.test.ts` covers; "very same page"; the lost notice) / 1 older (`Frame.tsx:78`) | Important fixed: new words. All nits taken. Older listed for the owner. |
| A2 | A, fixes only | 0 important / 1 nit (two tests check the old line is absent) / 0 older | Taken. |
| B1 | B: the mockup (accessibility auditor) | 0 important / 1 nit (B's two lines need a gap) / 1 older (Tab after the heading skips the words) | Both taken. After the build: look at 200% text to the end of the page, and Today at 200%. |
| C1 | C: the code (fresh agent, high) | 0 / 0 / 0 | Nothing to fix. |
| C1 | The built pages (accessibility auditor) | 0 / 0 / 0 | Not tried with a real screen reader. |

## The owner's OKs

- Asked for: Dec 24, "Do you want me to start on the calmer reply for sentences about being hurt? yes"
- Mockup (https://claude.ai/artifact/5AftKR6umC6x7JR7FwWU9Y): B, Dec 24
