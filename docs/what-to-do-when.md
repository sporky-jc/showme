# What to do when…

A one-page guide for the owner. Each part says what you'll see, what to do
first, and where to read more. Nothing here needs Claude.

Before real kids, also read `tasks/claude-before-real-kids-plan.md`.

## …you want to put staging's version on production (promote)

1. Pick a time outside class hours.
2. Check that production's bucket has a copy from last night (see "Backups"
   below). The first time, do "Before the first promote"
   there.
3. GitHub → **Actions** → **Promote to production** → **Run workflow**, with
   **staging** picked under "Use workflow from". Type `PROMOTE` in the first
   box. Leave "commit" empty.
4. It checks that QA Wolf passed that exact version on staging. If it then
   asks for your approval, approve it. (GitHub only asks while the repo is
   public.) If it fails, start a new run: a re-run never promotes.
5. When it's done, try production by hand: sign in, write a sentence,
   approve it as a teacher, see it in the Gallery.
6. Open `/api/health` on the production site: it should say
   `{"database":"ok"}`.
7. If production's worker is set up on the VM, update it (three commands,
   `worker/README.md`, "Production's worker"). Until then it waits and
   reads nothing.

More: the comments at the top of `.github/workflows/promote-production.yml`.

## …production is broken after a promote (roll back)

1. GitHub → **Actions** → **Promote to production** → **Run workflow**, from
   **staging**. Type `PROMOTE` in the first box.
2. In "commit", enter the commit production ran before. It's the commit
   `main` pointed to before the promote; the last good run's summary names
   it too.

   **After the first promote, not the version from Nov 24 (`a607691a`).** It
   doesn't know the newer tips: a student whose sentence was sent back with
   one would get an error in place of My sentences. Enter `2ba9d979` (Jan 1,
   tested on staging), or a later commit that staging ran and QA Wolf passed.
   If those are broken too, the Nov 24 one still works for everyone else.
3. If QA Wolf never tested that commit, tick **skip-qawolf-check**
   (emergency only).
4. Approve it if it asks, then try production by hand as above, and update
   production's worker the same way.

The database is not rolled back. If the promote damaged data, restore the
newest copy from before it (see "Backups"). A commit from before the nightly
copies saves none while it runs.

## …Scribbles must stop now

Fastest first:

1. **Any teacher:** Teacher page → **Pause Scribbles**. He stops approving
   and sending back, for every teacher, until someone turns him back on.
   Sentences wait for a teacher.
2. **The owner, if he is deciding:** Teacher page → Owner settings →
   **Stop Scribbles deciding**. Only the owner can turn deciding back on.
3. **All the way off:** set the GitHub variable `PRODUCTION_REVIEWER_MODE`
   to `off`, then promote again (the same version is fine), as above.

Nothing a kid wrote is lost: their sentences wait for a teacher.

## …Scribbles' worker is down

What you'll see: the "review line stuck" alert, or sentences waiting longer
than usual. Teachers can still decide every sentence by hand.

1. On the VM: `systemctl status scribbles-worker` and
   `journalctl -u scribbles-worker -n 50`. For production's worker, use
   `scribbles-worker-production` in both.
2. The error names are explained in `worker/README.md` ("Check on it").
   Production's worker also says `version-mismatch` when it hasn't been
   updated after a promote: update it as in the README.
3. Restart it: `sudo systemctl restart scribbles-worker` (or
   `scribbles-worker-production`).
4. If the VM itself is down, start it again from its cloud console.
   Sentences the worker was reading are handed out again after 15 minutes.

## …the database is down

What you'll see: the "database down" or uptime alarm
(`docs/production-alarms.md`), the site shows errors or can't load
sentences, and `/api/health` on the site says `{"database":"down"}`.

1. Open the database's own console (MongoDB Atlas) and look at its status
   and alerts.
2. If Atlas has an outage, wait for it; there is nothing to change in Show
   ME.
3. If the database was changed or lost data: `docs/backups.md`, "A real
   restore", starting with its first step.
4. Tell teachers the site is down for now. Kids' saved sentences are in the
   database, so they come back with it.
5. When it's back, `/api/health` says `{"database":"ok"}` again (it can
   take up to 10 seconds to notice).

## …someone writes to the help address

The Privacy page asks grown-ups to write to
showme.helpdesk.contact@gmail.com, so look at it often, spam folder too.
Turn on 2-Step Verification for that Google account: its mail is about
families.

1. **A question:** answer it. Never ask for a kid's real name or secret
   words, and never send a kid's sentences by email.
2. **It says a kid may be in danger:** do this one first. If it's happening
   now, tell the writer to call their local emergency number. If it isn't,
   answer the same day and ask them to talk to the kid's school or a doctor,
   or a child-abuse hotline if the danger may be at home (in the US,
   Childhelp: 1-800-422-4453). Keep the email.
3. **A sentence should come down now** (a real name, an address): sign in
   with a teacher account → Teacher page → **Recent decisions** → **Take out
   of gallery**, then send it back. You don't need to check who wrote first:
   it hides the sentence and asks the kid to try again. Older ones are under
   **Show older**. If the family is paused, unpause it first.
4. **"Please delete my account" or "my kid":** most people can do it
   themselves. Parents: My kids → Remove a kid, or Delete my account.
   Students who sign in with Google: My sentences → Delete my account. (A
   teacher's or the owner's account can't be deleted there.)
5. **They can't do it themselves:** first check the account is theirs. A
   "from" line can be faked, so write a **new** email to the address the
   account was signed up with, and wait for the answer from there.
   - The address is in the database (MongoDB Atlas → the `profiles`
     collection → `email`). Only look; don't change anything by hand.
   - A kid with a badge has no email: use their parent's. The kid's `classId`
     names a family in the `classes` collection, and its `owner` is the
     parent's profile.
   - Then ask Claude to help with the delete.
6. **You can't check it that way:** a parent writes about a student who signs
   in with Google (we only have the student's email), or someone lost their
   Google account. Say you got the email and are looking into it, delete
   nothing yet, and ask Claude.
7. **A kid writes:** if it sounds like danger, do 2 and keep the email. If
   not, answer kindly and shortly, ask for nothing about them, and ask them
   to have a grown-up write. Then delete the email.
8. **Someone asks about a kid who isn't theirs, or you can't tell:** don't
   say if the kid has an account.
9. **"Delete my emails":** delete them, then empty the trash.

## Backups

Production's database is on MongoDB Atlas's Free plan, which has no backups
of its own. The server saves a copy every night and keeps each for 7 days
(it needs a bucket first). A restore can lose up to a day of writing.

Everything is in `docs/backups.md`: setting it up, trying a restore, and a
real one. **In any database trouble, the first step of "A real restore" comes
first: keep the old copies safe.**

### Before the first promote

1. Set up production's bucket (`docs/backups.md`, part 1).
2. Save the first copy by hand, and try a restore of it.
3. Check the real data: in `backend/`, with production's `.env`, run
   `npm run check:contract:production`. It only reads, and prints counts. It
   should find no problems: one sentence that doesn't fit can stop a whole
   page for everyone. If it finds any, don't promote: ask Claude first.
4. Set the variable `PRODUCTION_BACKUP_BUCKET`, then promote.
5. The next morning, look for a copy from that night in the bucket.

## Where things are

| What | Where |
|---|---|
| Promote and roll back | GitHub → Actions → Promote to production |
| Production's settings | GitHub → Settings → Environments → production; Secrets and variables |
| Scribbles' switches | Teacher page (Pause), Owner settings (Stop deciding) |
| The workers | The VM: `scribbles-worker` (staging), `scribbles-worker-production`; `worker/README.md` |
| Is the database answering? | `/api/health` on the site |
| Alerts | Google Cloud Monitoring; `docs/production-alarms.md`, `docs/scribbles-watch-alerts.md` |
| The database | MongoDB Atlas |
| The nightly copies | Google Cloud Storage, the site's own project; `docs/backups.md` |
