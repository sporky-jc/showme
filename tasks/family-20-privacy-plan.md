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
the footer, About, the sign-up step and My kids.

## What changes

- `client/src/pages/Privacy.tsx` (new) and its test: the page. Words
  only: it asks the server for nothing and loads nothing from outside.
- `client/src/components/NavbarComp.tsx`: the route `/privacy`, and a
  link in the account menu and the signed-out menu.
- `client/src/components/Footer.tsx`: a "Privacy" link (desktop).
- `client/src/pages/About.tsx`: the same link by the copyright line
  (phones have no footer).
- `client/src/pages/Login.tsx`: a link beside "We keep your email, and no
  name." on the sign-up step.
- `client/src/pages/MyKids.tsx`: a link in the "Leaving Show ME" part.
- `client/src/theme/paper.css`: the page's styles, from the tokens.
- `docs/ai-reviewer-setup.md`: one line made true (see "Found on the
  way", 2).

No server file changes. No scan is needed.

## The page's words (draft, for the owner and the lawyer)

Every heading and line below is a draft. Square brackets are things only
the owner can fill in (choices 2 to 4). The claim table after it says
where the code makes each line true.

> # Privacy
>
> This page is for grown-ups. It says what Show ME keeps about you and
> your kids, who can see it, and how to delete it.
>
> ## What we keep about your kid
>
> We never ask for your kid's real name, email, grade or age.
>
> - A name the app picks, like Brave Otter.
> - Three secret words the app picks.
> - An id the app makes.
> - The sentences they write, and which sentences they liked.
> - For each device that knows them, a scrambled key and the day it
>   stops working.
>
> ## What we keep about you
>
> - Your email and your Google account id. No name and no picture.
> - We ask what year you were born to check that you are a grown-up.
>   Your answer stays on your device. We don't keep it.
> - The app sends no email. [We keep your email so the person who runs
>   Show ME can reach you about your family.]
>
> ## What kids write
>
> - A person at Show ME reads every sentence before anyone else sees it.
> - A sentence that is approved shows in the Gallery with your kid's
>   picked name. Anyone can open the Gallery.
> - "Keep this notebook private" on My kids is about a shared device: a
>   brother or sister must type the secret words. It does not keep
>   approved sentences out of the Gallery.
> - Kids type their own words, so a kid could type a real name or a
>   school. We look for private things like names, addresses and phone
>   numbers and send those sentences back, but no check catches
>   everything.
> - You can't read your kid's sentences from My kids yet.
>
> ## Computer helpers
>
> Computer models help the person who reads the sentences. They get a
> sentence's words and nothing else: never a name, an email or an id. A
> person always decides. [Which models are on right now: choice 4.]
>
> ## Other companies
>
> Show ME runs on these companies' computers:
>
> - Google: "Sign in with Google", the server, and the server's logs.
>   The logs keep ids for [30 days]. They hold no sentences.
> - MongoDB Atlas: the database.
> - Netlify: the website.
> - Cloudflare: the computer models.
> - Google Fonts: your browser gets the page's letters from Google.
>
> No ads. No trackers. We don't sell or share what we keep.
>
> ## On your device
>
> - A sign-in cookie that lasts 1 hour.
> - If you say a device is yours, a cookie that lets your kids tap their
>   name. It holds app-made ids and keys, never a name. It stops working
>   after a year, or 30 days if a kid set it up, counted from its last
>   use. "Sign out on every device" on My kids ends it at once.
> - Words your kid typed and hasn't sent yet.
> - Who is signed in, so the page opens fast.
>
> ## Deleting
>
> - **Remove a kid** on My kids. After 7 days the kid, their sentences
>   and their likes are deleted, and their sentences leave the Gallery.
>   You can press "Keep" until then.
> - **Delete my account** on My kids. After 7 days your kids, your
>   family and your account are deleted. For 30 days after that we keep
>   a scrambled copy of your Google account id, and nothing else, so the
>   account can't sign up again in that time.
> - One thing is kept: a sentence held because it worried us, that a
>   person hasn't decided on yet. It stays with no name on it until
>   they decide, then it is deleted.
> - There is no button to delete one sentence. [To ask, write to …]
>
> ## Students who sign in with Google
>
> Some students signed in with Google before families could sign up.
> For them we keep the first name, last name and email that Google
> gives us. The Gallery shows their first name and the first letter of
> their last name. [To delete such an account, write to …]
>
> ## Changes
>
> This page was last changed on [date]. [Who runs Show ME, and how to
> reach them.]

### Where each line is true (checked on `staging` at `6d42799`)

| Line | Where |
|---|---|
| Kid: picked name, secret words, app-made id, nothing else asked | `backend/controllers/classes.ts` (addKid), `backend/config/kidAccounts.ts`, `backend/utils/kidWords.ts`, `backend/models/profile.ts` |
| Device: scrambled key and end day | `backend/models/profile.ts` (`devices`), `backend/config/session.ts` |
| Grown-up: email and Google id, no name, no picture | `backend/controllers/auth.ts` (sign-up create; only `sub`, names and `email` are read from Google) |
| Birth year stays on the device | `client/src/pages/Login.tsx` |
| The app sends no email | no mail library in `backend/package.json` |
| No server answer holds a grown-up's email | `backend/controllers/auth.ts` (`forSelf`), `backend/contract/api.ts` |
| A person reads every sentence first; Gallery is approved only | `backend/models/gallery.ts` |
| Gallery is open to anyone; name shown | `backend/routes/routes.ts` (GET /Collections), `backend/contract/api.ts` |
| "Keep private" is about devices only | `backend/controllers/kidLogin.ts`, `backend/controllers/classes.ts` |
| Private things are looked for and sent back | `backend/reviewer/rules.ts`, `backend/reviewer/tips.ts` |
| A grown-up sees no sentences | `backend/contract/api.ts` (`Family`) |
| Models get words only | `backend/reviewer/reviewer.ts`, `backend/reviewer/hosted.ts`, `backend/tagger/tagger.ts`, `backend/controllers/worker.ts` |
| Logs: ids, no sentences | `backend/middlewares/requestLog.ts` |
| No ads or trackers | `client/index.html`, `client/package.json` |
| Cookies and their times | `backend/config/session.ts`, `backend/controllers/kidLogin.ts` |
| On the device: unsent words, who is signed in | `client/src/pages/Write.tsx`, `client/src/persistConfig.ts` |
| Remove, delete, 7 days, 30-day record, the kept sentence | `backend/controllers/classes.ts`, `removeKid.ts`, `deleteAccount.ts`, `backend/models/deletedAccount.ts`, `removedKid.ts` |
| No button deletes one sentence | `backend/routes/routes.ts` |
| Google students: names and email kept; Gallery name | `backend/controllers/auth.ts`, `backend/models/gallery.ts` |

Not in the code, so the owner confirms them (choice 4): how long Google
keeps the logs; where the database is; which models are on in
production; who runs the helper computer.

## Choices for the owner

1. **When the page shows.** Only while family sign-up is on (my pick: it
   is on in staging and off in production today, and most of the page is
   about families). Or always, which would need the page to be true for
   production today, where only Google students exist.
2. **How to reach you.** The page needs one way to ask for a deletion
   the buttons can't do (one sentence; a Google student's account). I
   can't make one up. An email address would be public. Tell me what to
   print, or pick "no address yet" and those two lines are left out
   until there is one.
3. **Who "we" is.** The name the page gives for who runs Show ME.
4. **Facts only you know.** Please confirm or correct each:
   - Google keeps the server's logs for 30 days.
   - The database is MongoDB Atlas. (Where, if you want it said.)
   - Which computer helpers are on in production today: none, the
     Cloudflare ones, the one on your own computer, Groq.
   - The line "We keep your email so the person who runs Show ME can
     reach you": say it (the spec's reason), or leave the reason out.
5. **Where the links go** (my pick, all four): the footer, About, the
   sign-up step, and My kids. The link's name is "Privacy".
6. **Google students.** Give them their own short part, as drafted (my
   pick: it is true and they exist), or leave them out until task 19
   moves them into families.
7. **The lawyer.** This plan ships the page to staging only. It doesn't
   go to production until your lawyer has read it and family sign-up is
   turned on there; both are yours to do.
8. **Mockup.** Two or three layouts come to you after this plan is
   OK'd.

## Found on the way (not fixed here)

1. A sign-up that hits a database error can put a grown-up's email in a
   log line. The family plan's line "no names and no words" in the logs
   is nearly true, not wholly. The page says only "ids" and "no
   sentences". Making the log line clean is a small server change of its
   own, if you want it.
2. `docs/ai-reviewer-setup.md` says sentences with personal details are
   "never sent at all". For the newer hosted helper they are sent with
   the details hidden. This plan corrects that line.
3. A teacher sees a Google student's whole name on the Teacher page.
   That is as built; the page's Google students part doesn't hide it
   (one more line can say so: choice 6).
4. The device cookie itself is set for 400 days; what it lets in ends
   after a year or 30 days. The page gives the times that matter to a
   family.
5. A small list on the device, of approved sentences already cheered
   for, isn't cleared at sign-out. It holds sentence ids only.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| Every page and link that exists today, and its name | The client tests (`NavbarComp`, `About`, `Login`, `MyKids`, `Footer`) pass unchanged but for the new link | |
| The footer's copyright line | `Footer` test | |
| Signed out, the page opens and asks the server for nothing new | The page's test counts requests | |
| No new outside script, font or tracker | `client/index.html` unchanged; a test that the page has no `<script>`, `<img>` or outside link but those named | |
| With family sign-up off, no "Privacy" link or route shows (choice 1) | A test with `classCodes` off | |
| Wording rules: American spelling, plain words, no banned phrases | `client/src/wording.test.ts` | |
| Contrast and 44px targets | `client/src/theme/contrast.test.ts`; a look at the page; the accessibility auditor | |
| The page's words are the ones the owner OK'd | The page's test holds the key lines; any later change shows in the diff | |

## Tools

| Job | Tool |
|---|---|
| Defaults | |

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| | | | |

## The owner's OKs

- Plan:
- Mockup:
- The page's words:
