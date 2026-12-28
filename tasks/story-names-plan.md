# Plan: help a child who names a well-known character

## Size

Big: road 2 touches `backend/reviewer`. Road 1 changes only a tip's words.

## The problem

"She solved it like Sherlock Holmes." reads as a real full name, so the rules
stop it as a personal detail. Nine Tells ask for an allusion, so this will come
up. Many names already pass: Harry Potter, Wonder Woman, Captain Marvel. So does
one name alone: Sherlock, Scrooge, Einstein, Superman.

What the child meets today, when no model sees a worry and Scribbles decides:
the sentence comes back with "Leave out private things like full names, addresses
and phone numbers." No teacher is told. While Scribbles only suggests, a person
decides.

## What Audit A taught us

The first plan let about 55 names through unless the child wrote "I" or "me".
In the auditor's trial, 49 of 66 worrying sentences would newly have passed the
word rules ("My dad locks my sister in her room like Snow White."). Some worries
would have been sent back as unkind, or approved if no model saw them. The stop
on names catches worries by accident, and loosening it needs far more care.

## Road 1 (recommended): keep the stop, fix the tip

The rules stay exactly as they are. When a full name on a short list of
characters is the only personal detail, the tip says:

> "Sherlock Holmes" looks like a full name. Just write "Sherlock". Leave out
> other private things too.

(The first idea was 'Is "Sherlock Holmes" from a story?'. Round 2 found it has
no answer for "no", and hides a second private thing the rules missed.)

- Where: `withNamedTip` in `backend/controllers/routes.ts`, which already names
  the words for other names. The list goes in `backend/utils/storyNames.ts`.
- When: only on a sentence that already has the privacy tip, and only if
  1. a full name or private detail is all the rules find in the sentence as
     written (nothing unkind or worrying, for example),
  2. it has a listed name (any capitals; not joined to another word by a hyphen
     or letter), and
  3. with every listed name made short, the rules find **nothing** more
     (`checkRules` passes and `hasNameDetails` is false). So a phone number,
     another full name, "Peter Parker Garcia" or "My name is Peter Parker" keep
     today's tip.
- With two listed names, the tip is about the first; the next comes after.
- The list is short: only names that everyone still knows when they are
  shortened, because the Tell asks for a story or hero everyone knows ("like
  Peter" names no one).
  - The hero's own name: Clark Kent (Superman), Bruce Wayne (Batman), Peter
    Parker (Spider-Man), Bruce Banner (Hulk), Carol Danvers (Captain
    Marvel)
  - One name: Sherlock Holmes (Sherlock), Ebenezer Scrooge (Scrooge), Huck Finn
    and Huckleberry Finn (Huck), Coraline Jones (Coraline), Mirabel Madrigal
    (Mirabel), Annabeth Chase (Annabeth), Bart Simpson (Bart), Homer Simpson
    (Homer), Albert Einstein (Einstein), Harry Houdini (Houdini)
- Left out: names with no famous short form (Tony Stark, Mary Poppins), names a
  classmate could have (Miles Morales, Kamala Khan), and stories a hurt child may point to
  (Oliver Twist, Matilda). They keep today's tip.
- The child changes one word, and "like Sherlock" passes the rules today.
- What a teacher is told, and what the models are asked, doesn't change. Nothing
  becomes less strict.
- **Not solved:** names with no good short form (Snow White, Robin Hood). They
  keep today's tip. A character not on the list does too.

## Road 2: let a few names through

About 12 names picked for the nine Tells, and only in a comparison ("like", "as
... as", "than"); never with I, me, my dad, a step-parent or a body part in the
sentence; and a teacher note on each one. Less strict about a worry, so it needs
the owner's OK. The auditor suggested these limits but hasn't tried them. The AI
models should first be measured on worries said through a character, on the
owner's computer.

## Must not change (road 1)

| Must not change | How it's checked | Done |
|---|---|---|
| What is held, sent back or approved, and what a teacher is told | `backend/reviewer` not in the diff | Yes |
| A real full name keeps today's tip ("Emma Garcia") | Test | Yes |
| A listed name with a surname after it, or an unkind sentence, keeps today's tip | Test over the whole list | Yes |
| A phone number or address beside a character's name keeps today's tip | Test | Yes |
| Every listed name is stopped today, and its short name passes | Test over the whole list | Yes |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1, the first plan | Fresh agent, 179 sentences tried | 5 / 6 / 2 | **Important:** the child is sent back, not held for a person, when Scribbles decides; rule 1 missed 49 worries; for some names a worry would turn into the kind-words tip; real people and schools slipped through; the before-and-after check had no such names in it. The first plan is dropped, and road 1 takes its place. **Older:** a character's name in small letters, and names on the old list, already pass ("I hide from my dad like Cinderella."), so the word rules miss some worries said through a character. |
| A2, road 1 | Same agent, road 1 only | 3 / 5 / 1 | Round 1's five closed or no longer apply. **Important, all fixed in the plan:** a short name like "Peter" is no allusion, so the list is shorter and heroes get their hero name; Miles Morales dropped; the tip's words are true either way and still mention other private things. **Nits:** all taken (both name checks, no tip on an unkind sentence, calmer words). **Older:** after a name is shortened, a worry about someone else can still get the kind-words tip, with the teacher told, as today. |
| C1 | Fresh agent, about 80 sentences and 11 deliberate breaks | 0 / 7 / 1 | **Nits fixed:** three gaps in the tests; "Hulk", not "the Hulk"; Kamala Khan dropped (a likely real name). **Left:** a real child called Peter Parker is told to write "Spider-Man" (no private detail gets out); rare odd orders ("Garcia Bruce Wayne"); a page where 150 sentences all have a listed name would take about a second. **Older:** many of these names pass in small letters. |

## The owner's OKs

- "Plan the names fix": Dec 27, in chat (the plan, not the build)
- "Build the clearer tip" (road 1): Dec 27, in chat
