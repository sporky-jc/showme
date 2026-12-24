# Weekly note to the owner: Dec 24, 2026

It covers everything since the last note (Dec 17): 49 merges into staging.
Production has not changed. Nothing merged makes Scribbles less strict about
a worry, and nothing turned Scribbles on anywhere.

## Merged into staging

**Before Scribbles may decide alone**

- **#515, #516, #519, #520** Decide mode, PRs 3 to 5 and their notes: the
  owner's switch, the mode itself, and a way to find and undo what Scribbles
  decided. All off until the owner turns on two switches.
- **#517, #518** Names written small are spotted and sent back with the
  privacy tip, and the older reviewer's outside helper gets a copy with the
  details hidden.
- **#521, #526** A full name is always sent back. After two send-backs, a
  teacher decides. The class week now has kids who try again.
- **#522, #531** A worry stays for the teacher when a kid changes the words,
  and after an undo.
- **#523, #524, #533** A "Have a look" list for sentences Scribbles decided
  after a worry was cleared.
- **#525** When the helpers can't agree on the writing, Scribbles waits for
  the big helper.

**Keeping kids' details safe**

- **#527, #528** Browsers keep no copy of the server's answers, and no full
  last name or email for who was signed in.
- **#529, #530** On a shared computer, the site asks "Are you Mia?" before it
  shows a student's work.

**Getting ready for real kids**

- **#538, #546, #555** The plan, and a "what to do when…" guide with the
  backup steps.
- **#541, #542** A health check that asks the database, and a how-to for
  alarms.
- **#543, #548, #550, #554** Production's own worker, workers that take
  turns, a gate in front of staging's models, and Node 24.
- **#536, #539, #559** The Privacy and About pages and the owner's screens
  say what is true today: Scribbles reads every sentence.
- **#556** The "suggest" report's plan, saved for later.

**What kids and teachers see**

- **#532, #535, #537, #544, #547, #549, #558, #563, #564** Scribbles in 3D:
  he moves as you write, gives a tip when pressed, and naps when you're away.
- **#552, #553** Scribbles stays calm beside a sentence that may tell of
  harm: no happy face and no praise.
- **#560, #562, #565** Teacher page: two real headings, and Recent decisions
  goes past the newest 50.
- **#567** New pictures for Days 15, 16 and 19.

**Tests only:** #557, #561, #566.

## Dropped or parked, and why

- **The "suggest" report** (your call, Dec 22): parked. It compares teachers
  with Scribbles on real students' sentences, and none are planned yet.
- **A backup copy of production's database now** (your call, Dec 22):
  skipped. You'll move to a plan with backups just before the promote.
- **Sense words** (your call): still paused, and off in production.

## Safety calls waiting

1. **Try "decide" on staging, with made-up kids.** This lets Scribbles
   approve or send back plain sentences by himself; worries still go to a
   teacher. All the code it was waiting for is merged. It changes
   REVIEWER_MODE, so only you can do it.
   *Recommended:* yes, for one class week on staging, outside the days you
   use staging for anything else. Keep production out of it.
2. **Another look at the code that applies his decisions** (from the last
   note). Its own reviews ended clean, and the PRs since then were reviewed
   too.
   *Recommended:* no extra review. The class week in 1 is the better test.
3. **When to promote.** Staging is 245 commits ahead of production, so
   production has none of the safety work above.
   *Recommended:* no real students on production before the promote.

## Also waiting on you, not safety calls

- **An address grown-ups can write to.** The Privacy page and the notes to
  teachers wait for it.
- **#551** Previews that rebuild themselves: it needs a one-time setup from
  you first (the steps are in the pull request).
  *Recommended:* leave it unless previews keep failing.
- **12 package updates** from Dependabot.
  *Recommended:* Claude takes them in small groups, tests first.
