# Plan: Privacy and About promise only that Scribbles reads every sentence

## Size

Normal: wording grown-ups and kids read, and the Privacy page's agreed
words (a snapshot test). No code paths change. The owner OKs the exact
words below.

## Goal

The pages promise only what Show ME can keep: **Scribbles reads every
sentence before it can show in the Gallery.** They no longer promise that a
person reads every sentence, that a person always decides, or that worrying
sentences get a person's review. Scribbles may be a person at Show ME,
computer models, or both, and the Privacy page says so plainly.

How we'll know it worked after merge: open staging's /privacy and /about and
read the lines below; the snapshot test holds the new words.

## What changes (before → after)

`client/src/pages/Privacy.tsx`:

1. The short of it, and "What kids write" (same line twice):
   - Before: "A person reads every sentence before it can show in the
     Gallery." / "A person at Show ME reads every sentence before it can
     show in the Gallery."
   - After (both): "Scribbles reads every sentence before it can show in
     the Gallery. Scribbles is our name for whoever reads: a person at Show
     ME, computer models, or both."
2. "What kids write", the names check:
   - Before: "A computer check may point out full names, addresses and
     phone numbers to the person who reads."
   - After: "A computer check may point out full names, addresses and phone
     numbers to Scribbles."
3. "Who can see what":
   - Before: "The people who read sentences for Show ME see waiting
     sentences and ones just decided, …"
   - After: "A few people who help run Show ME can see waiting sentences
     and ones just decided, …"
4. "Computer helpers":
   - Before: "Computer models may help the person who reads the sentences.
     … A person always decides what goes in the Gallery."
   - After: "Computer models may help Scribbles read, or may be Scribbles,
     and may decide what goes in the Gallery. …" (the middle sentences
     follow). In the next paragraph, "No person checks those picks."
     becomes "Those picks are not checked."
     (The middle sentences, about what models get and that we don't tell
     them who wrote it, stay.)
5. "Deleting":
   - Before: "One thing is kept: a sentence held because it worried us,
     that a person hasn't decided on yet. It stays with no name on it until
     they decide, then it is deleted."
   - After: "One thing is kept: a waiting sentence our checks held back.
     It stays with no name on it until it is decided, then it is deleted."
6. "Students who sign in with Google":
   - Before: "The people who read sentences see the whole name."
   - After: "A few people who help run Show ME can see the whole name."
7. "Changes": the date becomes the day this merges. The header comment's
   missing plan file name is corrected.

`client/src/pages/About.tsx` (kids read it):

8. Remove "Right now, a Show ME teacher reads every sentence as Scribbles."
   (and its comment). The heading "Scribbles reads every one." and the
   three points stay: each is still true.

Teacher-only screens (Owner settings, the Scribbles switch, the queue's
notes) are not changed: they describe how the switches work, for the
owner, and promise nothing to families.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every heading and button name on Privacy and About (QA Wolf finds them) | the Privacy heading test, unchanged; diff review | Yes: no heading, button or label line changed (Audit C) |
| Every other line of the Privacy page | the snapshot diff shows only the lines above | Yes: snapshot compared line by line (Audit C) |
| Each new line is true today (staging and production): who reads, who sees, what's kept on delete | Audit A reads the code (reviewer modes, Teacher page access, removeKid's stand-in) | Yes: Audit A rounds 1 and 2 |
| Plain words, American spelling | `client/src/wording.test.ts` | Yes: passes |
| No promise that a worry is seen by a person, anywhere a family reads | a grep of client pages and film captions for "person", "teacher", "worr" | Yes: only Teacher-page screens match (Audit C) |
| Privacy print rule and layout | no CSS change but removing About's unused `.paper-about__honest` class | Yes: a look at both pages at 320px and 1280px, no sideways scroll |

## Tests

- Update the Privacy snapshot with the new words (it is the record of the
  agreed words), `Privacy.test.tsx` where it expects "a sentence held
  because it worried us", and `About.test.tsx` where it checks the removed
  line.
- A test that neither page says "A person reads" or "A person always
  decides".

## Known, left

- Teacher-only screens (Owner settings, the Scribbles switch) still say
  worries always wait for a teacher. Since "have a look" (decide gaps PR 3),
  Scribbles may decide a worry the big helper cleared, so that owner-only
  line is no longer quite true. It needs its own small fix; not in this
  change.
- The before-real-kids list is planned next, separately.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C (medium) | 0 / 3 / 1 | Taken: the owner's OK recorded; the must-not-change rows ticked, and the CSS row says the dead class went; About's test also checks it never says a person reads or decides. Older: the owner-only "worries wait for a teacher" lines, under Known, left. |
| 2 | A (fixes) | 0 / 3 / 0 | All round 1 fixes hold and are true in code. Taken: the decide sentence moved up beside "or may be Scribbles"; "No person checks those picks." becomes "Those picks are not checked." Left: "a few people who help run Show ME" next to "One person runs Show ME" reads a little oddly but is true. |
| 1 | A | 1 / 5 / 2 | Important: "held for a closer look" still hinted at a worry review; now "a waiting sentence our checks held back". Nits taken: Scribbles is named on the Privacy page; "Computer helpers" reads plainly; "a few people who help run Show ME" in place of the Teacher page, which parents never see; the tests that change are listed. Older: the owner-only "worries wait for a teacher" lines, now under Known, left; a stale file name in Privacy.tsx's comment, fixed in this change. All lines checked true in code (admin access, removeKid's stand-in, decide mode). |

## The owner's OKs

- Plan and exact words: the owner, Dec 20 (Pacific), "Words OK build it", in this session.
