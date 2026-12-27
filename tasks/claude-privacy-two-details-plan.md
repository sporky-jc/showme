# Plan: two missing details on the Privacy page for families

## Size

Normal, because it changes what the Privacy page says we keep.

## Goal

The Privacy page shown while family sign-up is on says two things the Google
version already says: the browser also keeps the account id, and a sentence
kept after a delete can keep earlier words of it.

How we'll know it worked after merge: staging's `/privacy` says both.

## What changes

- `client/src/pages/Privacy.tsx`: the "Who is signed in" line and the "One
  thing is kept" line. Its snapshot.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every other word of this version | The snapshot's diff is these two lines | Yes |
| Every word of the Google version | Its snapshot is untouched | Yes |
| What the app keeps or deletes | No code outside the page changes | Yes |
| Names QA Wolf uses | None changed | Yes |

## Tools

Defaults. No mockup: words only, in lines that are already there.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | Plan and code in one pass, medium | 0 / 2 / 2 | Both lines true of the code. This log filled in; the other nit (how the last sentence reads) left as it is. Older, left: the browser also saves the account type and refreshers seen; helpers' notes on a kept sentence stay until it is decided |

## The owner's OKs

- "Add the two details" (Dec 26)
