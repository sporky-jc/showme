# Plan: a privacy page for grown-ups (family task 20)

Family plan task 20 (`tasks/family-sign-up-plan.md`): "A short page for
grown-ups, saying only what is true when it ships. The owner's lawyer
reads it before it goes to production."

## Size

Big, because it is a new screen.

## Goal

A grown-up can open one short page, signed in or not, and read in plain
words what Show ME keeps about them and their kids, who can see it, which
other companies hold it, what sits on their device, and how to delete it.
Every line on it is true of the code on the day it ships.

How we'll know it worked after merge: a look at the page on staging on a
phone and a desktop, signed out and signed in; the links to it work from
the footer, About and the sign-up step.

## What changes

- `client/src/pages/Privacy.tsx` (new) and its test: the page. Words
  only: the page itself makes no request and loads nothing from outside.
- `client/src/components/NavbarComp.tsx`: the route `/privacy`, only
  while family sign-up is on (choice 1). No menu changes.
- `client/src/components/Footer.tsx`: a "Privacy" link (desktop).
- `client/src/pages/About.tsx`: the same link by the copyright line
  (phones have no footer).
- `client/src/pages/Login.tsx`: a link beside "We keep your email, and no
  name." on the sign-up step. It opens in a new tab, so the sign-up
  stays where it was.
- `client/src/theme/paper.css`: the page's styles, from the tokens.
- `tasks/family-sign-up-plan.md`: tasks 10 and 19 each get the line
  "changes the Privacy page" (choice 7).
- `CLAUDE.md`: one house rule, only if the owner says yes (choice 8).

Three link spots, not more. Every link is a real `<a>` with a 44px
target (its own line or a padded block, never a word inside a sentence).

No server file changes. No scan is needed.

## The page's words (draft, for the owner and the lawyer)

Every heading and line below is a draft. Square brackets are things only
the owner can fill in or switch (choices 2 to 5). Lines marked (S) are
true only with some settings and are printed, dropped or reworded by
choice 4.

> # Privacy
>
> This page is for grown-ups. It says what Show ME keeps about you and
> your kids, who can see it, and how to delete it.
>
> [Who runs Show ME, and how to reach them.]
>
> ## What we keep about your kid
>
> We never ask for your kid's real name, email, grade or age.
>
> - A name the app picks, like Brave Otter.
> - Three secret words the app picks. We keep them readable, so you can
>   look them up on My kids.
> - An id the app makes, and which family they are in.
> - The sentences they write, and which sentences they liked.
> - Earlier versions of a sentence that were looked at, and what was
>   said about each. They stay until the kid is removed.
> - For each device that knows them, a scrambled key and the day it
>   stops working.
> - Dates, counts and settings the app needs to work: the day they
>   joined, when each sentence was written, wrong sign-in tries, which
>   refreshers they have seen.
>
> ## What we keep about you
>
> If you signed up here as a parent:
>
> - Your email and your Google account id. No name and no picture.
> - The day you signed up, and your family and its code.
> - We ask what year you were born to check that you are a grown-up.
>   We don't keep or send your answer.
> - The app sends no email. [We keep your email so the person who runs
>   Show ME can reach you about your family.]
>
> ## What kids write
>
> - A person at Show ME reads every sentence before anyone else sees it.
> - A sentence that is approved shows in the Gallery with your kid's
>   picked name. Anyone can open the Gallery. What the Gallery sends to
>   a browser also holds the time the sentence was written or last
>   changed.
> - "Keep this notebook private" on My kids is about a shared device: a
>   brother or sister must type the secret words. It does not keep
>   approved sentences out of the Gallery.
> - Kids type their own words, so a kid could type a real name or a
>   school. (S) A computer check points out full names, addresses and
>   phone numbers to the person who reads. No check catches everything.
> - My kids doesn't show you your kid's sentences yet. With their secret
>   words you can sign in as them and read their notebook.
>
> ## Who can see what
>
> - The people who read sentences for Show ME see waiting sentences and
>   ones just decided, with the picked name and a short family tag.
> - The person who runs Show ME also sees the picked names of the kids
>   in a family, and can pause a family. [They, and only they, can read
>   the database and the logs: choice 4.]
> - Anyone who has your family's code can see your kids' picked names.
>   The code is on every badge. "New code" on My kids makes a new one.
> - Anyone using a device that knows your kid sees their picked name.
>
> ## Computer helpers (S)
>
> Computer models help the person who reads the sentences. They get the
> sentence your kid typed and the sentence it answers. We don't tell
> them who wrote it. If your kid types a name in a sentence, the model
> sees it. A person always decides what goes in the Gallery.
>
> (S) For sentences already in the Gallery, computer models also pick
> out the sense words that light up there. No person checks those
> picks.
>
> ## Other companies
>
> Show ME runs on these companies' computers:
>
> - Google: "Sign in with Google", the server, and the server's logs.
>   The server is in the United States. The logs keep account ids for
>   [30 days].
> - MongoDB Atlas: the database[, in …].
> - Netlify: the website. Everything your browser sends to the server
>   passes through it.
> - (S) Cloudflare: the computer models.
> - (S) [Who hosts the helper computer that runs the other models.]
> - Google Fonts: your browser gets the page's letters from Google.
> - [GitHub: choice 4.]
>
> Show ME has no ads, and uses no tracking tools of its own. [What we keep goes only to
> the companies on this page: choice 5.]
>
> ## On your device
>
> - A sign-in cookie that lasts 1 hour.
> - If you say a device is yours, a cookie that lets your kids tap their
>   name. It holds app-made ids and keys, never a name. It stops working
>   after a year, or 30 days if a kid set it up, counted from its last
>   use. "Sign out on every device" on My kids ends it at once.
> - Words your kid typed and hasn't sent yet.
> - Who is signed in (for a student who signs in with Google, their
>   name and email), until Log out.
> - A copy of the Gallery, so it opens fast, and a list of which
>   approved sentences were already cheered for.
> - If someone answers the birth-year question as a kid, a mark that
>   lasts one day.
> - "Sign in with Google" may set Google's own cookies.
>
> ## Deleting
>
> - **Remove a kid** on My kids. Nothing changes for 7 days, and you
>   can press "Keep". Then the kid, their sentences and their likes are
>   deleted, and their sentences leave the Gallery.
> - **Delete my account** on My kids. Nothing changes for 7 days, and
>   you can press "Keep". Then your kids, your family and your account
>   are deleted. For 30 days after that we keep a scrambled copy of
>   your Google account id, so the account can't sign up again in that
>   time. The copy holds nothing else.
> - One thing is kept: a sentence held because it worried us, that a
>   person hasn't decided on yet. It stays with no name on it until
>   they decide, then it is deleted.
> - The server's logs still hold account ids until they run out.
> - There is no button to delete one sentence. [To ask, write to …]
>
> ## Students who sign in with Google
>
> Some students signed in with Google before families could sign up.
> For them we keep the first name, last name, email and account id that
> Google gives us. The Gallery shows their first name and the first
> letter of their last name. The people who read sentences see the
> whole name. [To ask about such an account, write to …]
>
> ## Changes
>
> This page was last changed on [date].

### Where each line is true (checked on `staging` at `6d42799`)

| Line | Where | Hangs on a setting |
|---|---|---|
| Kid: picked name, secret words (readable), app-made id, family | `backend/controllers/classes.ts` (addKid), `backend/config/kidAccounts.ts`, `backend/utils/kidWords.ts`, `backend/models/profile.ts` | |
| Earlier versions that were looked at stay until removal | `backend/models/reviewSuggestions.ts`, `reviewDecisions.ts`, `reviewLine.ts`, `sentenceWrites.ts` | a version is kept once a suggestion or a decision was saved for it |
| Device: scrambled key and end day | `backend/models/profile.ts` (`devices`), `backend/config/session.ts` | |
| Dates, counts, settings | `backend/models/profile.ts`, `backend/models/sentences.ts` | |
| Parent: email, Google id, sign-up day, family; no name or picture | `backend/controllers/auth.ts`, `backend/models/class.ts` | |
| Birth year not kept or sent | `client/src/pages/Login.tsx` | |
| The app sends no email | no mail library in `backend/package.json` | |
| A person reads every sentence first; Gallery is approved only, open to anyone, with name; its answer holds the time | `backend/models/gallery.ts`, `backend/routes/routes.ts`, `backend/contract/api.ts` | |
| "Keep private" is about devices only | `backend/controllers/kidLogin.ts`, `backend/controllers/classes.ts` | |
| A check points out full names, addresses, phone numbers | `backend/reviewer/rules.ts`, `backend/reviewer/tips.ts` | reviewer on |
| My kids shows no sentences; secret words do | `backend/contract/api.ts` (`Family`), `backend/controllers/classes.ts` | |
| Readers see waiting and just-decided sentences, the picked name and a family tag; the owner sees a family's kids' names and pauses | `backend/controllers/routes.ts`, `backend/controllers/pauseFamily.ts` | |
| A family's code lists its kids' picked names | `backend/controllers/kidLogin.ts` | |
| Models get the kid's sentence and the one it answers, not who wrote it | `backend/reviewer/reviewer.ts`, `backend/reviewer/hosted.ts`, `backend/tagger/tagger.ts`, `backend/controllers/worker.ts` | reviewer on; worker key; tagger switch |
| Server in the United States | `backend/index.ts` | |
| Sense words picked by models, unchecked | `backend/tagger/tagger.ts`, `backend/models/gallery.ts` | the owner's switch |
| Netlify passes every request | `client/public/_redirects` | |
| Logs keep ids | `backend/middlewares/requestLog.ts` | |
| No ads or tracking tools | `client/index.html`, `client/package.json` | |
| Cookies and their times | `backend/config/session.ts`, `backend/controllers/kidLogin.ts` | |
| On the device | `client/src/pages/Write.tsx`, `client/src/persistConfig.ts`, `client/src/components/useNewApprovals.ts`, `client/src/pages/Login.tsx` | |
| Remove, delete, 7 days, 30-day copy, the kept sentence | `backend/controllers/classes.ts`, `removeKid.ts`, `deleteAccount.ts`, `backend/models/deletedAccount.ts`, `removedKid.ts` | |
| No button deletes one sentence | `backend/routes/routes.ts` | |
| Google students: names, email, id kept; Gallery name; readers see the whole name | `backend/controllers/auth.ts`, `backend/models/gallery.ts`, `backend/contract/api.ts` | |

The page says nothing about what the logs don't hold. (A rare error line
can hold an email or a sentence's words: "Found on the way", 1.)

## Choices for the owner

1. **When the page shows.** Only while family sign-up is on (my pick: it
   is on in staging and off in production today, and most of the page is
   about families). Know what that means: production today holds only
   Google students, with real names and emails, and they get no page
   until sign-up is turned on there. Or always, with the page true for
   production today.
2. **How to reach you, and who "we" is.** The page needs a name for who
   runs Show ME and one way to ask for what the buttons can't do: to
   see or correct what is kept, to delete one sentence, to ask about a
   Google student's account. I can't make these up, and an email
   address would be public. Know also: no code does those jobs; you
   would do each by hand in the database. And the spec says never to
   delete a student who hasn't been moved, so the page only says "ask".
   With no address, the page ships with no way to ask anything; I'd
   wait for one.
3. **Who sees the link.** "Privacy" is a new word on the footer and on
   About, which kids see too. My pick: a signed-in kid doesn't get the
   link; everyone else does. Or everyone gets it.
4. **Facts only you know.** Please confirm or correct each:
   - Google keeps the server's logs for 30 days.
   - The database is MongoDB Atlas, and where it is.
   - Who can read the database and Google's logs: only you, or others
     too.
   - Which computer helpers are on in production today: the reviewer
     (so the check for private things runs), the Cloudflare models, the
     sense highlights, the models on the helper computer, and who hosts
     that computer. Lines marked (S) follow your answer.
   - Groq is never switched on. (Its terms bar data about kids under
     13. If that is right, the page leaves it out.)
   - The "shadow report" is run on production's sentences in GitHub, or
     never. If it is, GitHub goes on the list, and copies there aren't
     removed by "Remove".
   - The line "We keep your email so the person who runs Show ME can
     reach you": say it (the spec's reason), or leave the reason out.
5. **A promise about sharing.** "What we keep goes only to the
   companies on this page" is a promise about the future, not a fact of
   the code. Say it (my pick, with the lawyer's read), or leave it out.
   The first draft's "We don't sell or share" is gone: the page itself
   lists companies that get data.
6. **Google students.** Give them their own short part, as drafted (my
   pick: it is true and they exist), or leave them out until task 19.
7. **The order of tasks.** The spec puts this page after everything
   else, and tasks 10 and 19 each change it: task 10 adds a Cloudflare
   bot check on the sign-up page, and task 19 moves Google students. My
   pick: keep your order and build it now, so the lawyer can start
   reading, and each of those tasks changes the page in its own pull
   request (I'll add that line to both in the family plan). Or build
   this page last.
8. **Keeping it true.** Nothing warns when later code makes the page
   false. My pick: one new house rule in `CLAUDE.md`, in this pull
   request: "A change to what is kept, logged, sent to another company
   or left on a device changes the Privacy page in the same pull
   request." It is your file, so it is your call.
9. **The lawyer.** This plan ships the page to staging only. Production
   waits for your lawyer and for family sign-up to be turned on there.
   Open questions for them, named and not answered here:
   - whether the tick box and the birth-year question count as a
     parent's consent, and whether kids' own words count as personal
     information;
   - Google students: names and emails came from a child's own sign-in,
     with no parent step;
   - how a parent asks to see, correct or delete data, and how parents
     learn of a change to this page;
   - data kept in the United States, and visitors from elsewhere;
   - whether Google's and Netlify's own records hold internet
     addresses, and database backups after a deletion (neither is in
     the code);
   - each company's terms for kids' data, Google Fonts and "Sign in
     with Google" included;
   - whether a scrambled copy of an id is still personal data.
10. **Mockup.** Two or three layouts come to you after this plan is
    OK'd.

## Found on the way (not fixed here)

1. A sign-up that hits a database error can put a grown-up's email in a
   log line, and one rare reviewer error could put a sentence's words in
   one. So the page makes no claim about what the logs don't hold.
   Making those lines clean is a small server change of its own.
2. Earlier versions of a sentence stay in the reviewer's records after
   an edit. A kid who typed an address, was sent back and fixed it still
   has the address kept until they are removed. The page says so.
   Deleting old versions on an edit would be a task of its own.
3. `docs/ai-reviewer-setup.md` says sentences with personal details are
   "never sent at all". For the newer helpers that isn't so. A tiny
   pull request of its own can correct the line.
4. The production shadow report can print shortened words of real
   sentences into a GitHub run summary (choice 4).
5. The fonts come from Google on every page, kids' pages too. Serving
   them from the site itself would take one company off the list.
6. The footer's one link today isn't a real link and is under 44px.
7. The device cookie itself is set for 400 days; what it lets in ends
   after a year or 30 days. The page gives the times that matter.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| No file under `backend/` changes | The diff | |
| Every page, menu and link that exists today, and its name; the kid's menu; the phone's bottom links | The client tests (`NavbarComp`, `About`, `Login`, `Footer`) pass with no change but the new link | |
| The footer's copyright line; "We keep your email, and no name." | `Footer` and `Login` tests | |
| The sign-up step stays open when the link is pressed | A `Login` test: the link opens a new tab | |
| The page itself makes no request, and has no script, picture or outside link | The page's test | |
| `client/index.html` | The diff | |
| With family sign-up off, no "Privacy" link or route (choice 1); a signed-in kid gets no link (choice 3) | Tests for each | |
| American spelling, no banned phrases | `client/src/wording.test.ts` | |
| Plain words | The owner's read of the draft above | |
| Contrast; 44px for each new link; real `<a>` elements | `client/src/theme/contrast.test.ts`; a look at the page; the accessibility auditor | |
| The page's words are the ones the owner OK'd | The page's test holds the key lines | |
| QA Wolf names | No name changes; the pull request lists "Privacy" as new | |

## Tools

| Job | Tool |
|---|---|
| Defaults | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A | 9 / 13 / 6. Important: the helpers line said models get "nothing else" and never a name, but a name typed in a sentence reaches them; the private-things line overstated (only while the reviewer is on, only full names, and a person decides); "we don't share" sat beside a list of companies that get data; "nothing else" kept after a deletion was false (logs, the kept sentence); the kid's list left out earlier versions of a sentence and more; the companies list left out the helper computer's host, GitHub and what passes through Netlify; the page ships before tasks 10 and 19, which change it; nothing keeps it true later; a menu link would show kids a new word. | All taken or put to the owner as a choice. The draft is rewritten line by line; a "Who can see what" part is added; lines that hang on a setting are marked; choices added for who sees the link, the sharing promise, the order of tasks, and a house rule that keeps the page true; link spots cut from six to three; the docs fix moved out. Older ones listed under "Found on the way". |
| 2 | A (fixes only) | 1 / 11 / 0. Eight of nine fixed, one partly. Important and new: "in the United States" sat over the whole list of companies, but only the server's place is in the code. Nits in reworded lines: the Gallery page shows no day (its answer holds a time); readers also see just-decided sentences, and the owner a family's kids' names; "can read everything" is not a fact of the code; the sense highlights are picked by models with no person checking; "tips" should be "refreshers"; "no tracking tools" needed "of its own". | All taken: the place is said of the server only, and the database's place is a question for the owner; each reworded line fixed; a line for the sense highlights; who can read the database is a question for the owner. These last fixes were not audited again (the playbook stops at two rounds); the lawyer and the owner read the words, and Audit C reads the built page. |
| 1 | B (mockup: layouts A, B, C) | 3 / 7 / 2. A (one long page): none important. B (parts that fold): the part names aren't headings; folded parts don't print; on a phone the bottom menu hides a focused part name. C (jump links and cards): nits only (long lines, the list fills a phone's first screen, Back steps). All: new links get the thin default focus ring. Older: every tab is named "Show ME"; no skip link. The auditor's pick: A. | My pick is A too, with: the app's focus ring on the new links, and the tab named "Privacy" on this page (the sign-up link opens it in a new tab). B's and C's findings fall away if A is picked. The About link and the sign-up link weren't drawn; Audit C's accessibility pass checks them built. |
| 1 | C (code, high) | 4 / 6 / 0. Important: "No names and no words" about the logs was false; the list of companies left out Groq and Grafana under the promise "only the companies on this page"; no test stopped the "no address yet" line reaching production's families; the tab-name change fought the check-in count. Nits: the helper computer names no company; what GitHub keeps outlasts a removal; "before anyone else sees it" was too flat; the date; the safe-area inset; the line for tasks 10 and 19. Nine of ten test mutations caught; deleting a line of words was not. | All taken. The false sentence is gone and a test keeps it out; Groq, Grafana and what GitHub keeps are on the page; a test reads production's settings file; the tab name is left alone; every word is pinned by a snapshot. Round 2 checks these. |
| 1 | C (accessibility, built page) | 2 / 3 / 3. Important: print put the phone's menu over the words on each sheet; the footer and About links opened the page at its end with focus lost. Nits: a signed-in Google student still gets the link; find-in-page can't reach shut parts; no "current page" mark on the link. Older: the footer's "Show ME" link is small and not a real link; the bottom menu at 400% zoom; moves between pages aren't announced. | Both important fixed and looked at (print: ten parts, no menu; the links land at the top with the page's name in focus). The mark is added. Left for the owner: the Google student's link, find-in-page. |
| 2 | C (fixes only) | 0 / 4 / 0. Every finding fixed; the date stays open until the merge day. Each new line (Groq, Grafana, GitHub, what stays after deleting, the helper computer) is true of the code. The production test fails when it should. Nits: that test must run from `client/` and reads the first FEATURES line; Back to the page lands at its top. The auditor emptied one workflow file in the worktree by mistake and put it back at once; nothing was committed (checked: the worktree matches the pushed branch). | Nits left as they are. |
| | After merge | Merged as #413 (`c0f79f1`) on the owner's ask, December 9 Pacific. Staging's checks green, QA Wolf's run included. On staging: `/privacy` opens with its ten parts, and About has the link. | The page's words stay a draft until the owner and the lawyer have read them; the checklist is in #413. Task 20 is built; not ticked in the family plan until the words are OK'd. |

## The owner's OKs

- Plan: December 10. The owner asked for my recommendation, got it, and
  answered its two questions. Taken as: the plan is OK with my picks
  (choices 1, 3, 5, 6, 7, 9).
  - Choice 2: the owner runs Show ME by themself for now, so the page
    says "one person runs Show ME". There is no address yet: the page
    is built with that line as a marked blank, and it must not go to
    production while the blank is empty (the pull request says so, and
    the page's test fails if the blank's words ship with sign-up on in
    production's settings file).
  - Choice 4: not answered now. Lines about helpers and companies say
    "may" and list all the code can use. The database's place, how long
    logs are kept and who can read them stay as marked blanks, on a
    checklist in the pull request, to fill before production.
  - Choice 8 (the house rule in `CLAUDE.md`): recommended, not yet said
    yes to in the owner's own words. Asked again with the mockup.
- Mockup: December 10. The owner picked **B** (a short box, then parts
  that open), because it is not lengthy. Built with the audit's fixes
  for B: each part's name is a real heading with a button in it, every
  part prints, the phone's bottom menu doesn't cover a part's button,
  the plus mark isn't read out, and all parts start shut.
- The page's words:
