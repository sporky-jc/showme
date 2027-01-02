# Plan: a free nightly copy of the database

Replaces the Flex step (item 5 of `tasks/claude-before-real-kids-plan.md`):
the owner wants the database free and reliable (Dec 25 PT).

## Size

Big: kids' data, `.github/workflows`, a restore path. Several pull requests.

## Goal

Production stays on MongoDB Atlas's Free plan, which has no backups. Every
night the backend saves a full copy to a private Google Cloud Storage bucket,
keeps about a week of them, and raises an alarm when a copy is missing. The
owner can put a copy back for $0.

How we'll know it worked after merge: staging has a new copy each of 3 nights
in a row, and one of them, put into an empty practice database, has the same
number of documents in every collection as the copy's own list says.

## What it doesn't do

- Up to a day of writing can be lost (the same as Flex).
- It isn't an uptime promise: if Atlas is down, the site is down.
- The bucket is in the same Google project as the server. It covers a lost or
  damaged Atlas database, not a lost Google account.

## The design

### Saving (`backend/backup/`)

- **Runs in the existing 5-minute schedule** (`reviewer` in
  `backend/index.ts`), not a new function. A new function would break a
  rollback: an older commit doesn't have it, and Firebase's deploy stops when
  asked to delete a function without a person there. It also stays inside the
  free schedules.
- **When:** 10:00 UTC (2 or 3am Pacific), and again at 10:40 and 11:20 if
  there's still no good copy made since 10:00. After the
  timed removals and in its own try/catch, before the `mode === "off"` return,
  since production's Scribbles may be off.
- **That tick does nothing else after it** but the review line: no tagger,
  hosted model or old reviewer. The hosted model alone can take 200 seconds,
  and the whole run has 300.
- **What:** every collection the database lists (not the models, so none is
  forgotten), all read from **one moment** (a MongoDB snapshot session), so a
  kid is never saved without their family. If Atlas Free can't do that, the
  order is sentences, profiles, classes, then the rest. PR 1 finds out which
  on staging before it's relied on.
- **Exact:** streamed with a cursor, values not converted, as canonical EJSON
  (`relaxed: false`), one document a line, gzipped. The last line lists the
  collections, their counts and their indexes.
- **Checked before it counts:** written to `pending/<date-time>`, read back,
  counted against its own list, and only then copied to
  `backups/<date-time>`. Only files in `backups/` are "a good copy". A run
  that stops destroys its upload.
- **Bounds:** 120 seconds in all, reading back included; streamed, so memory
  stays small. Measured in PR 1: 6 MB more memory for 84 MB of data
  (151 MB of the 256 MiB it had then), and about 32 seconds at the timer's speed.
- **Only with `BACKUP_BUCKET` set.** Unset, it does nothing.
- **The library:** `@google-cloud/storage` goes in `dependencies` (today it
  is only an optional part of `firebase-admin`). It is imported inside the
  backup's try/catch, so a missing library can't take the site down.

### The bucket (the owner makes it, once per project; Claude writes the steps)

- `us-central1` (inside Google's free 5 GB), private, public access
  prevented, uniform access.
- Deletes a file in `backups/` 7 days after it was made, in `pending/` after
  1 day. **Soft delete and versioning off**: soft delete is on by default
  and would keep kids' data a week longer than we say.
- The function's account may make and read files there, never delete or
  replace one.

### Knowing it works

- Once an hour a log line: `backup: "ok"`, `"late"` (newest copy over 26
  hours old, or none), `"failed"` or `"shrunk"` (profiles or sentences are
  under half of the most in any copy still kept, so it says so every night
  until the good copies are gone). No names, words, ids or addresses.
- The same line has the database's size, and `databaseFull: true` over 300 MB
  (the Free plan holds about 512 MB, and a copy much over 300 MB may not fit in
  its 120 seconds), and how long the copy took.
- Two alarms in `docs/production-alarms.md`: any `late`, `failed`,
  `shrunk` or `databaseFull`; and no `backup` line at all for 3 hours.
- This matters most because files delete themselves: a week of unseen
  trouble would leave no good copy. So the guide's **first step in any
  database trouble is to put every copy in a second folder**, `keep/`, that
  no rule deletes from, and its last is to delete that folder, within 7 days.
  (Turning the delete rule off can take Google 24 hours to act on.)

### Putting a copy back

- `npm run backup:restore`, run in Google Cloud Shell (free, in the browser),
  so kids' data never touches a laptop or GitHub. The connection string is
  typed at a hidden prompt.
- It **only writes into an empty database** and refuses any other. A real
  restore goes into a new empty database; then `DATABASE_ACCESS` is changed
  and production is promoted again. The damaged one is kept to compare
  with, for 7 days at most.
- It puts the documents in, compares counts with the copy's list, then builds
  the indexes and stops with an error if one fails.
- The guide says to promote **the commit `main` points to**, typed into
  "commit". Left empty, it would ship staging's version mid-emergency.
- Practice uses a second free cluster in its own Atlas project, instead of
  the paid M10 in today's guide. It's deleted the same day.
- **Removals after a restore:** ones already begun in the copy finish by
  themselves. Ones not begun get 2 more days, so a "Keep" pressed after the
  copy can be pressed again (Q2).
- **What a restore brings back:** the guide lists it, to check against the
  damaged database where it can still be read: sentences taken down since,
  devices signed out, family codes replaced, and any "Remove" or
  "Delete my account" pressed after the copy.

### The first copy, before the promote

Production's code today has no backup. The owner runs `npm run backup:save`
once from Cloud Shell, with the same code, then does a practice restore, then
promotes. For those few days a copy exists that production doesn't mention.
Production has no Privacy page today, with or without a copy.

## Pull requests, in order

1. `backend/backup/`, its tests, the two scripts and the call in `index.ts`.
   Does nothing without `BACKUP_BUCKET`.
2. The Privacy page: Google also keeps nightly copies of the database; after a
   delete, copies stay for up to 9 days (7, plus the time Google takes to
   clear them). With it, `docs/what-to-do-when.md` and
   `docs/production-alarms.md`. Merged before any bucket is set.
3. `BACKUP_BUCKET` in both deploy workflows, from a variable for each site.
   Low "scan changes" first.
4. The owner makes staging's bucket; Claude checks 3 nights and one practice
   restore.
5. The owner makes production's bucket, saves the first copy, practices a
   restore, and promotes.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Removals, the watch, the review line and the tagger run as today, even when a backup fails, hangs or runs out of time (except the slow steps a backup tick skips) | Tests on the schedule with a failing and a slow backup | |
| Nothing happens without `BACKUP_BUCKET` | Test | |
| A backup only reads the database | Test: every collection is the same before and after | |
| A restore never writes to a database that holds anything | Test | |
| Ids, dates and every field come back exactly (but for the 2-day hold on removals) | Test: save, restore, compare every document | |
| A backup tick ends inside the 300 seconds, and the next full tick (10 minutes later) does what it skipped | Test on the schedule | |
| A copy that fails its check is never in `backups/`, and the night's next try still runs | Test | |
| The site starts and answers without the storage library | Test | |
| No name, sentence, id or connection string in a log | Test on the exact log fields | |
| A rollback to a commit without backups still deploys | No new function is exported | |
| Deleted kids' data is gone from copies when the Privacy page says | The bucket's settings, read back in the setup steps | |
| Scribbles' mode, sense and every flag stay as they are | Not touched | |

## Tools

| Job | Tool |
|---|---|
| Understand | done in the chat |
| Plan audit | A fresh agent, `doubt-driven-development` brief |
| Build | tests first, `ponytail` at `lite` |
| Code review | `code-review`, high, by a fresh agent |
| Security | `security-auditor` agent on PR 1; `claude-security` "scan changes", low, on PR 3 |

## Questions for the owner

- **Q1. How long to keep copies?** Recommended: 7 days. Longer helps if damage
  is noticed late, but keeps deleted kids' writing longer.
- **Q2. After a restore, what about removals waiting in the copy?**
  Recommended: hold the ones not begun for 2 days, then let them go ahead. A
  wrong delete can't be undone; 2 days late can.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| A1 | Fresh agent | 10 / 5 / 0 | All 10 taken in: `shrunk` alarm and delete rule off first; `pending/` then `backups/`; the tick skips the hosted model; one moment for all collections; the library a real dependency, loaded safely; removals held 2 days; what a restore brings back; end dates for old databases; the commit to promote; indexes built and checked. Nits: canonical EJSON, times in names, 3 tries, narrow bucket access, the first copy's gap said plainly. |
| A2 | Same agent, fixes only | 0 / 6 / 0 | All 10 fixed. The 6 nits taken in: what a backup tick skips and for how long; the hold as an exception; `shrunk` compares with every kept copy; a date to turn the delete rule back on; "Delete my account" in the restore list. |
| C1 (PR 1) | Fresh agent, code | 0 / 7 / 0 | Fixed: a console-made folder counted as a copy; `oneMoment` now in the log and the save script; a slow bucket also skips the slow steps, so a run stays inside 300 seconds; a lost answer no longer reads as `failed`; a test that a late save is never kept. Left: collection options (none are used) and cursors open after a stopped copy (MongoDB closes them). |
| Security (PR 1) | `security-auditor` agent | 0 / 5 / 0 | Fixed: errors never quote a document or a line; the empty check runs again just before writing; odd collection names. For PR 2's guide: wait for the question before pasting the address, and check a copy's date and counts before choosing it. For PR 4: take away the bucket's default "project editor" rights, and read the rights back. |
| C1 (PR 2) | Fresh agent | 5 / 4 / 1 | All five fixed: `backup:save` needs the database's name and refuses one with no people; the real restore shows where the name goes in the address; `keep/` instead of turning the rule off; the Privacy page says "usually up to 9 days, or longer while we fix a problem"; "What comes back" starts with Scribbles' switches and paused families. A copy's age now comes from its name, so one put back by hand isn't "new". Nits and the older one fixed. |
| C2 (PR 2) | Same agent, fixes only | 0 / 1 / 0 | All five fixed. The nit (a copy put back by hand gets a new 7 days, so delete it too) went in with PR 3. |
| C1 (PR 3) | Fresh agent | 0 / 2 / 0 | Both fixed: tests for the bucket's name in the deploy script, and "small letters" in the guide. |
| Scan (PR 3) | Claude Security, "scan changes", low | 0 findings | Run on the workflow change, before the two nit fixes (a test and a word). |

## Part 4: staging's nights

- A good copy every night from Dec 27 to Jan 1. Dec 27 had two: the timer ran
  a minute early (fixed in #637).
- Dec 27: the owner's practice restore. All 16 collections matched the copy's
  list, and the sentences looked right. The practice project was deleted the
  same day.
- Dec 30 was saved on the third try. At 10:00 UTC the timer ran out of memory
  (258 of 256 MiB); nothing was logged at 10:40, during a deploy. It ran out
  once more on Jan 1. So the timer now has 512 MiB. It runs about 4 minutes a
  day in all (284 runs, 240 seconds), about 1% of Google's
  free memory allowance and at most 4% of its processor one.

## The owner's OKs

- Asked for on Dec 25 PT, in the chat: "Open PR & plan backup".
- Dec 25 PT, in the chat: "Build the backup" (asked with "keeping copies for 7
  days", Q1). Q2: Claude's recommended answer, told to the owner.
