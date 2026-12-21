# Production alarms: how to set them up

Item 7 of `tasks/claude-before-real-kids-plan.md`. These are set up once, by
hand, in the Google Cloud console of **production's** Firebase project. Nothing
about them is in this repository, so this page is the record. Staging's
Scribbles alerts are in `docs/scribbles-watch-alerts.md`; the steps are the
same, in the other project.

Set these up **before real kids**, and before Scribbles is turned on in
production.

## 1. Where the alarms go

1. Google Cloud console → production's project → **Monitoring → Alerting →
   Edit notification channels**.
2. Under **Email**, **Add new**: the email of the Google account you sign
   in with is fine. Nobody else sees it. **Save**.

## 2. The site and its database are up (uptime check)

Needs `GET /health` (PR #541) on production, so after a promote that
includes it.

1. **Monitoring → Uptime checks → Create uptime check**.
2. **Protocol** HTTPS, **Resource type** URL, **Hostname** production's
   website (the Netlify address), **Path** `/api/health`. This checks the
   website's forwarding to the server too.
3. **Check frequency** 5 minutes. **Timeout** 15 seconds (a server that
   has just started may wait up to 8 seconds for the database).
4. **Response validation:** content matches `"database":"ok"`; status 2xx
   (a 503 means the database is down).
5. **Alert:** on, to your email. Name it `Show ME: down`.

## 3. The database stopped answering (log alert)

The uptime check only looks every 5 minutes, from outside. This one fires on
the first failed check inside any server.

1. **Logging → Logs Explorer**, this query, **Run query**:

   ```
   jsonPayload.health="database-down"
   ```

2. **Actions → Create log alert**. Name `Show ME: database down`.
   **Time between notifications** 1 hr; **autoclose** 2 hr. Your email.
   **Save**.

## 4. Server errors

Every request that fails on our side writes a line at ERROR (the request
log, `backend/middlewares/requestLog.ts`).

1. **Logging → Log-based metrics → Create metric**: **Counter**, name
   `server_errors`, filter:

   ```
   severity>=ERROR AND jsonPayload.status>=500
   ```

2. **Monitoring → Alerting → Create policy**: metric `server_errors`,
   **Rolling window** 10 min, **sum**, **above 5**. Your email. Name it
   `Show ME: server errors`.

When the database is down, `/health` answers 503 too, so this alarm and the
two above fire together. That's one problem, not three.

## 5. Scribbles

Only where Scribbles runs: production's `PRODUCTION_REVIEWER_MODE` is
`suggest` or `decide`, and the production worker is set up. Same steps as
`docs/scribbles-watch-alerts.md`, in production's project:

- `jsonPayload.scribblesWatch="stuck"`: the review line looks stuck (the
  worker is quiet, or a sentence has waited too long). Name it
  `Scribbles: review line stuck`.
- The watch itself stopped: a metric on
  `jsonPayload.scribblesWatch=("ok" OR "stuck")`, alarm when it is absent
  for 1 hour. Name it `Scribbles: watch stopped`.
- In decide only:
  - `jsonPayload.scribblesDecideLimit=true`: Scribbles hit his hourly
    limit and stopped himself.
  - `jsonPayload.scribblesApplyStopped:*` (any value): a run couldn't apply
    his decisions; he decides nothing until it works.

## 6. Check they work

- **Uptime:** its page should show green from every place it checks from.
- **Logs:** `jsonPayload.scribblesWatch="ok"` shows a line every run where
  Scribbles is on.
- **A test alarm:** each notification channel has **Send test
  notification**. Do it once, so you know the email arrives.

## When an alarm comes

See `docs/what-to-do-when.md`: "the database is down", "Scribbles' worker
is down", "Scribbles must stop now".

## Cost

A few log lines, one uptime check, one log-based metric and a few alert
policies. Check the current Cloud Monitoring and Cloud Logging pricing pages
before you start; small use like this has usually been inside the free
allowance, but prices change. Any cost is the owner's call.
