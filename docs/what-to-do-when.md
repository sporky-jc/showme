# What to do when…

A one-page guide for the owner. Each part says what you'll see, what to do
first, and where to read more. Nothing here needs Claude.

Before real kids, also read `tasks/claude-before-real-kids-plan.md`.

## …you want to put staging's version on production (promote)

1. Pick a time outside class hours.
2. Take a snapshot of production's database first (see "Backups" below).
3. GitHub → **Actions** → **Promote to production** → **Run workflow**, with
   **staging** picked under "Use workflow from". Leave "commit" empty.
4. It checks that QA Wolf passed that exact version on staging, then asks
   for your approval. Approve it.
5. When it's done, try production by hand: sign in, write a sentence,
   approve it as a teacher, see it in the Gallery.

More: the comments at the top of `.github/workflows/promote-production.yml`.

## …production is broken after a promote (roll back)

1. GitHub → **Actions** → **Promote to production** → **Run workflow**, from
   **staging**.
2. In "commit", enter the commit production ran before. It's the commit
   `main` pointed to before the promote; the last good run's summary names
   it too.
3. If QA Wolf never tested that commit, tick **skip-qawolf-check**
   (emergency only).
4. Approve it, then try production by hand as above.

The database is not rolled back. If the promote changed data, restore the
snapshot you took first (see "Backups").

## …Scribbles must stop now

Fastest first:

1. **Any teacher:** Teacher page → **Pause Scribbles**. He stops approving
   and sending back, for every teacher, until someone turns him back on.
   Sentences wait for a teacher.
2. **The owner, if he is deciding:** Teacher page → Owner settings →
   **Stop Scribbles deciding**. Only the owner can turn deciding back on.
3. **All the way off:** set the GitHub variable `PRODUCTION_REVIEWER_MODE`
   to `off`, then promote again (the same version is fine). This takes a
   promote and your approval.

Nothing a kid wrote is lost: their sentences wait for a teacher.

## …Scribbles' worker is down

What you'll see: the "review line stuck" alert, or sentences waiting longer
than usual. Teachers can still decide every sentence by hand.

1. On the VM: `systemctl status scribbles-worker` and
   `journalctl -u scribbles-worker -n 50`.
2. The error names are explained in `worker/README.md` ("Check on it").
3. Restart it: `sudo systemctl restart scribbles-worker`.
4. If the VM itself is down, start it again from its cloud console.
   Sentences the worker was reading are handed out again after 15 minutes.

## …the database is down

What you'll see: the site shows errors or can't load sentences; the server
logs show database connection errors.

1. Open the database's own console (MongoDB Atlas) and look at its status
   and alerts.
2. If Atlas has an outage, wait for it; there is nothing to change in Show
   ME.
3. If the database was changed or lost data, restore a backup (below).
4. Tell teachers the site is down for now. Kids' saved sentences are in the
   database, so they come back with it.

## Backups

Production's database is on MongoDB Atlas. Check this **before real kids**,
and once a term after that.

1. In Atlas, open production's cluster → **Backup**. Make sure backups are
   on, and note how often and how long they are kept. (Some plans need a
   paid tier for backups. That's the owner's call.)
2. **Snapshot before a promote:** **Backup** → **Take snapshot now**.
3. **Try a restore once:** restore the newest snapshot to a spare cluster,
   never over production. Open it and check that sentences and profiles
   are there. Then delete the spare cluster.
4. **A real restore:** only if production's data is wrong or lost. Restore
   the last good snapshot. Anything written after it is lost, so pick the
   newest one from before the problem.

## Where things are

| What | Where |
|---|---|
| Promote and roll back | GitHub → Actions → Promote to production |
| Production's settings | GitHub → Settings → Environments → production; Secrets and variables |
| Scribbles' switches | Teacher page (Pause), Owner settings (Stop deciding) |
| The worker | The VM; `worker/README.md` |
| Alerts | Google Cloud Monitoring; `docs/scribbles-watch-alerts.md` (staging today) |
| The database | MongoDB Atlas |
