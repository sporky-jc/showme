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

How we'll know it worked after merge: on staging, QA Wolf's flow "Visitor
filters the Gallery by sense with the sense finder" passes again (it fails
today on the check "Visible Gallery card 6 has a lit Taste word mark"). And
the app's own sense code, run over the whole staging Gallery, finds no card
under any sense without a word lit in that sense (today: 1 of 206).

## What changes

- `client/src/senses.ts`: `sensePieces` takes one more thing, the pressed
  sense, if any. A word that uses the pressed sense, by the very rule the
  finder uses, gets that sense. Every other word, and every word with no
  sense pressed, is read exactly as today.
- `client/src/components/Cards.tsx`: takes the pressed sense and hands it on.
- `client/src/pages/Collection.tsx`: hands the finder's sense to the cards.
- Tests first: `client/src/senses.test.ts`, and the Gallery's page test.
- No new element, color, name or wording: no mockup. The words screen
  readers hear ("Uses feel and taste") come from the lit words, so they
  follow by themselves.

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
| Colors and contrast | No CSS change; `contrast.test.ts` | |

## Tools

| Job | Tool |
|---|---|
| Defaults | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Choice 1 (light the pressed sense first): 9 December 2026, in chat.
- Plan:
