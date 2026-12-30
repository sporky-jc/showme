# Weekly note to the owner: Dec 31, 2026

It covers everything since the last note (Dec 24): 81 merges into staging, up
to #657. Production has not changed: it still runs the Nov 24 version. By
their plans' checks, nothing merged makes Scribbles less strict about a
worry. No merge turned Scribbles on anywhere.

Added after this draft:

- **#658** On a shared computer, refreshers are saved for the right student.
- **#659** Editing one sentence never overwrites another.
- **#660** Sound words like "plinked" aren't marked as spelling mistakes, and
  "technique missing" shows on a card only where it counted.
- **#661** Look-alikes no longer count as a **simile, metaphor or
  personification**.
  - *What it gives:* on 229 new sentences, wrong passes fell from 17 to 2 of
    30 for similes, 3 to 1 of 22 for metaphor and 7 to 0 of 22 for
    personification. 1 of 70 real ones went back. The full 622 ended the same
    for every sentence.
  - *On staging:* 4 of 5 right. One look-alike still passed: "ran exactly like
    our coach showed her". Both helpers took it for a simile.
  - *Not fixed:* allusion. Nothing tried passed, so it stays as it was.
- **#663** The staging line test has simile sentences of its own.
- **#664** #661 could hold a teacher's FYI for more than an hour when the
  second helper was away. Fixed the same day. No worry was held up.
  - *Older, still there:* with that helper away and nothing to send back, an
    FYI waits until it's back.
- **#665** A plain fact, like a true number, no longer counts as **hyperbole**.
  - *What it gives:* on 69 new sentences, 0 of 36 without it passed. On older
    ones, 11 of 21 used to. The full 622 ended the same for every sentence.
  - *What it costs:* 2 of 33 real ones went back, both quiet ones.
  - *On staging:* a true number went back and a real hyperbole was approved.
    The simile look-alike above still passed.

## Merged into staging

**Worries and Scribbles' checks**

- **#657** Both small helpers are now asked if **someone else** in the
  sentence is being hurt. One "yes" puts it in "Needs you now".
  - *What it gives:* on our made-up worries, 123 of 127 reach "Needs you
    now", up from 99. 2 more wait on the big helper, and 2 don't get there.
  - *What it costs:* a few more false alarms. The question called 6 of 351
    ordinary sentences a worry, and 1 of 33 harmless ones in the new set.
    Most sentences also settle more slowly, waiting for one more answer from
    each helper (the plan doesn't say how long). An FYI waits an hour at most.
  - *The limit it missed:* the question alone missed 3 of 63 worries, and the
    limit was 1. You said to build it if the big test passed, and it did.
- **#652** A worry told through a story character, on a Tell that asks for
  one, is never cleared as "just a story" when both helpers worry.
- **#645, #653, #656** Better checks and tips for sound words and alliteration.
- **#593, #651** Two kids talking no longer looks like a full name (a few
  real full names in dialogue are caught less often; you have the list). A
  famous character's full name gets a clearer tip.

**Keeping each student's work their own**

- **#570, #572, #609** Students who sign in with Google can delete their
  account. A sentence still waiting to be read is never deleted.
- **#574, #575, #597, #600, #601, #610** Fixes for two students
  who share a computer, so their work isn't mixed up.
- **#607, #613, #620, #623** Words stay when a sign-in runs out, and the site
  says so when a sign-in can't open the page.

**Families, privacy and backups**

- **#631 to #636** A parent's clear, saved yes, and one code gets a kid in.
- **#614, #627 to #630** The Privacy page is true for Google sign-in and says
  where grown-ups can write. There is a short Terms page.
- **#616, #617, #619, #637** A free nightly copy of the database, and how to
  put one back. It runs only where a storage bucket is set.

**What kids and parents see**

- **#640, #643, #644, #646 to #650** 150 Tells in three sets (Starter,
  Stretch, Leap), a short quiz to pick one, and parents can change it.
- **#569, #615, #638, #639, #641** Our own pictures, quicker to load.
- **#580, #583, #595, #596, #598, #599, #602 to #606, #612, #618, #625**
  Scribbles in 3D: smoother, and no cheering while a sentence needs a fix.
- **#571, #573, #576, #586, #608, #624, #626** Calmer words, small page fixes.

**Libraries and tests:** #577, #578, #584, #585, #589 to #592, #611, #621,
#622, #642. The known security problems in our libraries are fixed.

## Dropped or parked, and why

- **Letting some characters' full names through:** dropped. In a trial, 49 of
  66 worrying sentences would have passed the word rules. #651 took its place.
- **A paid database plan** (your call, Dec 25): the free copy replaces it.
- **#551** Previews that rebuild themselves: closed on Dec 29, not merged.
- **Routine updates of two libraries** (3D drawing, finding names): stopped.
  They could change Scribbles' look or miss names. Security fixes still come.
- **Still parked:** the "suggest" report, and sense words in production.

## Safety calls waiting

1. **Some unkind sentences still go to "Needs you now".** You said mean ones
   go back with a kind tip and an FYI. In our two test sets, 5 of 60 mean
   ones went to "Needs you now" even without #657. Moving them is less
   strict, so it needs your OK.
   *Recommended, corrected on Dec 30:* not the rule this note first gave
   ("only where both helpers say nobody is hurt"). Checked on 790 sentences,
   it would have moved 21 real worries too, most about the writer. A second
   idea can't help either: both helpers say "real" about all 5. So leave it
   as it is: `tasks/kind-tip-plan.md`.
2. **Try "decide" on staging, with made-up kids.** Scribbles would approve or
   send back plain sentences by himself; worries still go to a teacher. It
   changes REVIEWER_MODE, so only you can do it.
   *Recommended:* yes, for one class week on staging only.
3. **When to promote.** Production has none of the safety work above.
   *Recommended:* no real students there before the promote, and save and
   test a copy of its database first.

## Also waiting on you, not safety calls

- **The Terms page:** a lawyer should read it before real students come.
- **3 package updates** from Dependabot. *Recommended:* Claude takes them.
