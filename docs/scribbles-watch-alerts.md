# Scribbles watch: the email alerts

The backend's 10-minute timer (`reviewer` in `backend/index.ts`) checks
Scribbles' review line each run (`backend/reviewer/watch.ts`) and writes one
log line:

- `scribblesWatch: "ok"`: fine.
- `scribblesWatch: "stuck"`: the worker on the VM has been quiet for over 30
  minutes while sentences wait for it (`worker-quiet`), or a sentence has
  waited over 2 hours (`long-wait`). The line says which, with counts and
  minutes only.

It only runs where the review line runs: `REVIEWER_MODE` is `suggest` and
`WORKER_KEY` is set (staging, for now).

Two Google Cloud Monitoring alerts turn those lines into emails. They're set up
once, by hand, in the Google Cloud console of the **staging** Firebase project.
Nothing about them is in this repository, so this page is the record.

## 1. Where the emails go

1. Open the Google Cloud console for the staging Firebase project.
2. Go to **Monitoring → Alerting → Edit notification channels**.
3. Under **Email**, click **Add new**, enter your email and a name, then
   **Save**.

## 2. Alert: "the review line looks stuck"

1. Go to **Logging → Logs Explorer**.
2. Paste this query, then **Run query**:

   ```
   jsonPayload.scribblesWatch="stuck"
   ```

   (Nothing shows until the line is stuck. That's fine.)
3. Click **Actions → Create log alert**.
4. Name it `Scribbles: review line stuck`. In the documentation box, paste
   `See docs/scribbles-watch-alerts.md in the showme repository.`
5. **Next** (the query is already filled in).
6. **Time between notifications:** `1 hr`. **Incident autoclose duration:**
   `2 hr`. So: one email when it starts, a reminder at most hourly, and it
   closes by itself once no "stuck" line has come for 2 hours.
7. **Notification channels:** pick your email. **Save**.

## 3. Alert: "the watch itself stopped"

This catches the timer or the watch failing, which would otherwise be silent.

1. Go to **Logging → Log-based metrics → Create metric**.
2. Type **Counter**, name `scribbles_watch_runs`, and this filter:

   ```
   jsonPayload.scribblesWatch=("ok" OR "stuck")
   ```

   **Create metric**.
3. Go to **Monitoring → Alerting → Create policy**.
4. **Select a metric:** search `scribbles_watch_runs` (under
   *Logging → User-defined*), **Apply**.
5. **Condition type: Metric absence**, **Trigger absence time: 1 hour**.
6. **Notification channels:** your email. Name it
   `Scribbles: watch stopped`. **Create policy**.

## In decide mode (tasks/decide-mode-plan.md)

Two more log fields to set alerts on, the same way as above, once the deploy
says `decide`:

- `jsonPayload.scribblesDecideLimit=true`: Scribbles made 60 decisions in an
  hour and stopped himself. The Owner settings show "Scribbles decides:
  stopped". Check Recent decisions, then let him decide again.
- `jsonPayload.scribblesApplyStopped` (any value): a run couldn't apply
  Scribbles' decisions at all (for example the database was away). He
  decides nothing until it works again; nothing reaches a kid wrongly.

## Check it works

- The next 10-minute run should log `Scribbles watch: …`. In Logs Explorer,
  `jsonPayload.scribblesWatch="ok" OR jsonPayload.scribblesWatch="stuck"`
  should show a line about every 10 minutes.
- While Stage 2's backlog is still waiting (over 2 hours), the "stuck" alert will send
  its first email within about 10 minutes. That proves the email path works.

## When an email comes

- **worker-quiet:** the VM, Ollama or the worker is down. On the VM, run
  `journalctl -u scribbles-worker -n 30` and `sudo docker ps`.
- **long-wait** only: the line is slow for its work (a big backlog, such as a
  line test, does this). Nothing to fix unless it lasts.
- **watch stopped:** the backend's timer or its database is down. Check the
  `reviewer` function's logs in the Firebase console.

## Cost

These are a few log lines every 10 minutes, one log-based metric and two
alert policies. Check the current Cloud Monitoring and Cloud Logging pricing
pages. Small uses like this have usually been inside the free allowance, but
Google has been changing alerting prices.

The "Scribbles watch" workflow on GitHub still runs the same check **by hand**
(Actions → Scribbles watch → Run workflow) and opens or closes a GitHub issue.
It no longer runs on a schedule: GitHub ran it once in 13 hours.
