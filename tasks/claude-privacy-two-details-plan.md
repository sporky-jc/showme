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
| Every other word of this version | The snapshot's diff is these two lines | |
| Every word of the Google version | Its snapshot is untouched | |
| What the app keeps or deletes | No code outside the page changes | |
| Names QA Wolf uses | None changed | |

## Tools

Defaults. No mockup: words only, in lines that are already there.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|

## The owner's OKs

- "Add the two details" (Dec 26)
