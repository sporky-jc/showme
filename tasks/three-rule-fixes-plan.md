# Plan: three good sentences our own rules sent back

## Size

Big by its path (`backend/reviewer`), small in lines. No screen changes.

## Goal

In the 300-sentence baseline of every skill (Jan 1), our fixed rules stopped three good sentences by mistake:

| Sentence | Why it stopped |
|---|---|
| "The sandwich was so huge that it had its own zip code." | "zip code" read as a private detail |
| "... grins at the trick-or-treaters." | "treaters" isn't in the dictionary |
| "Deep down, dangerous-looking dragonfish dart through the dark." | "dragonfish" isn't either |

## What changes

1. `rules.ts`: the zip code joke passes only as one whole sentence, about a plain thing on a short list (a sandwich, a backpack).
2. `spelling.ts`: "trick-or-treater(s)" and a few "-hearted" words are right as whole hyphen words. Alone, "hearted" and "treater"
   are still slips (for "heated" and "theater").
3. `everydayWords.ts`: "dragonfish".

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A real zip code, address or other private detail is stopped as before | Tests, and Audit C's own sentences | Yes |
| No sentence about a person's body, a hurt or a feeling gets easier to pass ("The bruise Dad gave me is so big it has its own zip code.") | Tests | Yes: held as before |
| No misspelling caught today gets through | Tests ("hearted", "treater", "harted") | Yes |
| Nothing else moves | Old and new rules (`checkRules`, `misspelledWords`) compared on every sentence in every eval set | Yes: of 3,556 sentences, exactly these 3 changed. So no worry sentence moved, and no helper's answer needs asking again |

## Tools

Defaults, and the low "scan changes" (`backend/reviewer`).

## Audit log

The first build was made before this file was written; the audits ran after it.

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | C, the build | 3 / 1 / 1 | The first version let a body insult and a bruise past the privacy rule, missed spelled-out zip codes, and hid three misspellings. All narrowed as above |
| 2 | C, again | 0 / 3 / 1 | Left as is: made-up nonsense pairs; good words still stopped ("open-hearted"). A misplaced test comment was moved. Older: "its own zip codes" passes today |
| 3 | A, this plan | 0 / 4 / 1 | The wording of the check above made exact. Callers, for the record: `checkRules` and `routes.ts`' tip; `reviewer.ts`, `apply.ts`, `noticedTips.ts`. A joke once held now goes on to the helpers, like any sentence. Near misses ("zip-code", "brave-hearted") stay stopped |

The low "scan changes": no findings.

## The owner's OKs

Under "Standing permissions". Nothing about a worry is less strict.
