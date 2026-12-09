# Plan: a card found by a sense lights a word in that sense

Read `.claude/playbook.md` first. Nothing is built until the owner OKs this.

## Size

Normal, because it changes what kids see in the Gallery (which color a word
lights up in). Client only. No security scan: none of the listed paths.

## Goal

When a sense is pressed in the Gallery's sense finder, every card it shows
has at least one word lit in that sense's color.

Today one kind of card breaks that. A few words are on two senses' lists
("lick" is Feel and Taste). The finder counts such a word for either sense,
but the card lights it in the first sense on the list only (See, Hear, Feel,
Smell, Taste). So a card can show under Taste with its word lit as Feel.
The owner chose the fix on 9 December 2026: light the pressed sense first.

How we'll know it worked after merge: the app's own sense code, run over
the whole staging Gallery with each sense pressed, finds no card without a
word lit in that sense (today: 1 of 206, the "lick" card under Taste). That
is the main check, because the Gallery opens shuffled, so which cards a
QA Wolf run sees changes each time. Then QA Wolf's flow "Visitor filters the
Gallery by sense with the sense finder" passes again on staging.

**Where it stands:** merged into `staging` on 9 December 2026 (#406), on the owner's ask. Both checks done on staging: the sweep over the whole Gallery (202 sentences that day) finds no card without a word lit in the pressed sense, and QA Wolf's run after the merge passed every flow.

## What changes

- `client/src/senses.ts`: `sensePieces` takes one more thing, the pressed
  sense, if any. A word that uses the pressed sense, by the very rule the
  finder uses, gets that sense. Every other word, and every word with no
  sense pressed, is read exactly as today.
- `client/src/components/Cards.tsx`: takes the pressed sense and hands it on.
- `client/src/pages/Collection.tsx`: hands the finder's sense to the cards.
- Tests first: `client/src/senses.test.ts`, `client/src/components/Cards.test.tsx`
  and `client/src/pages/Collection.test.tsx`, with a "lick" sentence.
- What follows from the owner's choice: the same card can look different
  under different senses. The "lick" card lights "lick" as Feel with no
  sense pressed or under Feel, and as Taste under Taste; what screen readers
  hear follows ("Uses feel", then "Uses taste").
- Left alone: a word in letters outside plain A to Z that only look like
  English ones lights nothing today, pressed or not. Kids don't type those.
- No new element, color, name or wording: no mockup.

A smaller way exists (show a card under a sense only if a word is already
lit in it), but then a sentence about tasting would never show under Taste.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| With no sense pressed, every card lights exactly as today | Today's `sensePieces` tests pass untouched; a test over sample sentences: same pieces with and without the new input left out | |
| Which cards the finder shows, and its count, for each sense | No change to the finder's rule; the page test's counts untouched | |
| A word the sense tagger tagged keeps its tagged sense, pressed or not ("sweet perfume" stays Smell under Taste) | Test | |
| A word that doesn't use the pressed sense keeps its color | Test | |
| The pieces still read as the whole sentence | Today's test, and one with a sense pressed | |
| The Tell's text on a card (QA Wolf reads it), headings, the sense buttons' names | No change; the page test | |
| With the `senseHighlights` feature off: plain sentences, no finder | Today's tests untouched | |
| The Write page's sense coach (it uses `senseWords`, not this) | Untouched; its tests | |
| The frame picker's preview card (it shows a card with no sense pressed) | `Cards.test.tsx`'s tests of today untouched | |
| Show more and where the keyboard goes after it; likes; shuffled and newest order | `Collection.test.tsx`, `CollectionLikes.test.tsx` untouched | |
| Colors and contrast | No CSS change; `contrast.test.ts` | |

## Tools

| Job | Tool |
|---|---|
| Defaults | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A r1 | Fresh code reviewer, with a probe over every list word | No important finding. The bug's account is right; "lick" is the only word on two lists; the fix covers every card the finder shows; only the frame picker also shows cards, unchanged. Nits: name the Cards test, say the card looks different per sense, two table rows, make the whole-Gallery sweep the main check, one out-of-scope case. Older: a dog's "lick" shows under Taste. | Nits written in. The older item goes to the owner. |
| C r1 | Fresh code reviewer, medium, with a probe of 60,000 made-up sentences | No important finding: every sentence the finder finds has a word lit in the pressed sense; nothing changes with no sense pressed. Nits: one comment, two tests to add. Older: color alone tells sighted readers which sense a lit word is; a dog's "lick" shows under Taste. | Nits fixed. No round 2: nits only. Older items go to the owner. |
| Accessibility | Fresh accessibility auditor, this change only | No new failure; better than before for screen readers (a found card now names the pressed sense). Older: sense by color alone for sighted readers; Feel pink and Taste orange sit close. Not checked: a real screen reader. | Nothing to fix here. The older item goes to the owner. |

## The owner's OKs

- Choice 1 (light the pressed sense first): 9 December 2026, in chat.
- Plan: 9 December 2026, in chat ("Plan OK; build it").
