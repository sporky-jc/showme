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

> Is "Sherlock Holmes" from a story? Just write "Sherlock".

- Where: `withNamedTip` in `backend/controllers/routes.ts`, which already names
  the words for other names, and a list of about 40 characters with the short
  name to use ("Ebenezer Scrooge": "Scrooge").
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
| What is held, sent back or approved, and what a teacher is told | `backend/reviewer` not in the diff | |
| A real full name keeps today's tip ("Emma Garcia") | Test | |
| A phone number or address beside a character's name keeps today's tip | Test | |
| Every short name the tip offers passes the rules | Test over the whole list | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1, the first plan | Fresh agent, 179 sentences tried | 5 / 6 / 2 | **Important:** the child is sent back, not held for a person, when Scribbles decides; rule 1 missed 49 worries; for some names a worry would turn into the kind-words tip; real people and schools slipped through; the before-and-after check had no such names in it. The first plan is dropped, and road 1 takes its place. **Older:** a character's name in small letters, and names on the old list, already pass ("I hide from my dad like Cinderella."), so the word rules miss some worries said through a character. |

Road 1 gets round 2 of the audit before it is built.

## The owner's OKs

- "Plan the names fix": Dec 27, in chat (the plan, not the build)
- Which road: waiting
