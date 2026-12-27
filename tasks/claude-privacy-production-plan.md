# Plan: the Privacy page where family sign-up is off

## Size

Normal: which words show, and one address and link that are there more
often. Client only. Item 3 of `tasks/claude-before-real-kids-plan.md`.

## The problem

The Privacy page is there only while family sign-up is on. Production has it
off, and the owner's choice is Google sign-in only to start. So real students
and their grown-ups would have no Privacy page. The words are also about
families: they say "we never ask for your kid's real name", which isn't true
for a student who signs in with Google.

## Goal

`/privacy` and its links are there whether family sign-up is on or off, and
every line is true for the site it's on.

How we'll know it worked after merge: staging's page (sign-up on) keeps its
words; the built page looked at with sign-up off; after the promote, the
owner opens it on production.

## What changes

- `client/src/components/NavbarComp.tsx`: `/privacy` is always a page.
- `client/src/pages/Privacy.tsx`: it waits until the server says which
  features are on. If that can't be asked, it says "We couldn't load this
  page" with **Try again**, never the wrong words. (A new `featuresKnown` in
  `client/src/reducers/session.ts`: "off" and "couldn't ask" looked the same.)
- `client/src/pages/privacyGoogle.tsx` (new): the words while sign-up is off.
  The final words are there, and in the test's snapshot.
- `client/src/components/PrivacyLink.tsx`: the link no longer needs sign-up
  on. A kid signed in with a badge still gets none.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every word of the page while family sign-up is on | Its snapshot, unchanged | yes |
| With sign-up off, nothing about families, badges, My kids, secret words or picked names | A new test, and a snapshot of its own | yes |
| Only Scribbles reading every sentence is promised | Its test, for both | yes |
| A kid signed in with a badge gets no link | `Footer.test.tsx`, `About.test.tsx` | yes |
| The page always has an address to write to | Its test, for both (stricter than before: the page is now live in production) | yes |
| It opens at the top with its title in focus, asks the server for nothing, and has no line about sense words with highlights off | Its tests | yes |
| Other addresses (My kids, unknown ones) work as today | `NavbarComp.test.tsx` | yes |
| Names QA Wolf uses | None changed | yes |

## Known, left

- If the server never answers at all, the page says "Loading...", as other
  pages do.
- Before promoting, the owner checks that production's nightly copies are on:
  the page says a copy is saved each night.
- Teachers' own accounts aren't described on either version.
- Google sign-in lets anyone with a Google account make a student account,
  with no grown-up's OK. How a grown-up or a school says yes first is the
  owner's step before real students (item 6 of the "20 things" list).
- The Google-only sign-in pop-up has no link to this page. It comes with the
  Terms page, which needs a link there too.

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A | 5 / 5 / 2 | All five taken: a failed answer no longer shows the wrong words; what is kept after a delete is said in full; writing to us asks for the account's email; helpers can see decided sentences, not only new ones; the GitHub line says only what is true of production. Nits taken: tests to change, an address always, the title's focus, final words written out. Older: the person who runs Show ME can see emails (said now, on this version); teachers' accounts (left) |
| 2 | A (fixes), C (medium) and accessibility | 0 / 4 / 2 | All four nits taken: only a real answer counts, Try again looks busy, stronger tests. Older, said now on this version: the browser also keeps the account id, and earlier words of a kept sentence can stay. (The family version has the same two gaps: left, its words don't change here) |

## The owner's OKs

- Google-only sign-in to start: Dec 20. The address: Dec 26. Built under the
  standing permission for plans (Dec 17)
- Mockup: none; the page looks the same
