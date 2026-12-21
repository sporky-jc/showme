# Plan: the browser keeps no full last name or email

## Size

Big, because it's about student data on shared computers. It changes only
the client (`client/src/persistConfig.ts`, the Privacy page line, and tests), none of the paths
CLAUDE.md asks a Claude Security scan for. So: Audit A, then the build
(standing permission: Audit A with no open important finding is enough),
tests first, Audit C at high, and the `security-auditor` agent.

## Goal

The app saves "who was signed in" in the browser (`persist:root` in
`localStorage`), so pages can draw at once and the early-start script
(`earlyStart.ts`) knows a student from a visitor. Most kids never log out:
they close the tab. Today the saved copy then keeps their **last name** (and
a Google student's **email**) for the next person on that computer.

After this, the saved copy holds only what drawing the page needs: the id,
first name, **the first letter of the last name** (as the Gallery already
shows everyone: "Mia T."), role, whether they're a teacher, and the
refreshers they've seen. The whole last name and the email live only in
memory, from the server's answer. The top bar's initials ("MT") and
Frame's "Mia T." look the same as today on first paint.

How we'll know it worked after merge: on staging, sign in, close the tab,
reopen the site, and in the browser's storage `persist:root` has only the
last name's first letter and no `email`. Signed in, the account menu still
shows the full name.

## What changes

- `client/src/persistConfig.ts`: a redux-persist transform on the `user`
  part that, when saving, leaves out `email` and cuts `lastName` to its
  first letter the way the Gallery does (`initialOf` in
  `backend/contract/api.ts`: trimmed, then the first character). No last
  name stays no last name; nobody signed in (`{}`) stays `{}`. On load the user has that slim copy until the app's own
  "who is signed in" check answers (it runs on every visit already,
  `checkSession`), which fills in the full user. No version bump or new
  migration: redux-persist writes every saved part back through the
  transform on the first save of each visit, so an older full copy is gone
  then.
- `client/src/pages/Privacy.tsx`: the line "Who is signed in (for a student
  who signs in with Google, their name and email), until Log out" becomes
  "Who is signed in, until Log out. For a student who signs in with Google,
  that's their first name and the first letter of their last name." (A kid's
  saved name is their picked name; a grown-up has none.) The page's "last
  changed" date moves to the day this merges.
- Tests:
  - `client/src/persistConfig.test.ts`: saving a signed-in user writes the
    last initial and no email; an older saved copy with the full last name
    and email is saved back without them; id, first name, role, teacher flag
    and refreshers are still saved.
  - A first-paint test: a slim saved copy shows the same initials before the
    session check answers.
  - The Privacy test, and the wording test, pass with the new line.

Left as they are:
- The first name and last initial stay saved: a choice. That's what the
  Gallery shows anyone about a kid, and the top bar and Frame need it to
  draw at once. For a Google student it also keeps their Google account id,
  as today.
- Log out, "Let someone else write" and "Forget me" already empty the saved
  user.
- The early-start script reads only whether a user is saved and their role.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A signed-in person still sees their full name in the account menu | test: after the session check, the menu has first and last name; QA Wolf "Teacher uses the redesigned navigation and account menu". (Offline, when the check gets no answer, the menu shows "Mia T" for that visit: accepted.) | NavbarComp tests pass; QA Wolf on the PR |
| First paint and the early-start script still tell a student from a visitor | earlyStart tests pass; the saved copy still has `id` and `role` | yes, earlyStart tests pass |
| Teachers still reach the Teacher page after a reload | Admin waits for the session check today; Admin tests pass | yes |
| Nothing else saved changes (Tell list, gallery) | persistConfig test | yes |
| Frame's preview still shows "Mia T." on first paint | it reads the first letter of `lastName`, which is saved; a Frame test with a slim user | yes, new Frame test |
| First paint shows the same top bar initials as today | the first-paint test (slim copy, before the check) | yes, new NavbarComp test |
| Wording and house rules | only the Privacy line changes; the wording test passes | yes; client suite 70 files, 1112 tests |

## Tools

| Job | Tool |
|---|---|
| Audit A: the plan | a fresh agent with the `doubt-driven-development` brief |
| Build | `test-driven-development`, `ponytail` at `lite` |
| Audit C: code | `code-review` at high, by a fresh agent |
| Security | the `security-auditor` agent (no Claude Security scan: not a CLAUDE.md path) |
| Check | the client suite; QA Wolf flows on the PR |

## Later, not in this PR

- For up to an hour after a kid closes the tab, the sign-in cookie still
  works: the next person who opens the site is signed in as that kid. A
  bigger shared-computer gap than this one; it needs its own plan.
- The Back button after log out can show the last page (the browser's
  back/forward cache).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | security-auditor | 0 / 2 / 3 | Same two nits as Audit C (null last name: fixed; add the Google account id to the Privacy line: not taken, the owner OK'd that wording). Older: a live sign-in cookie gives the whole user back; Google's own prompt; HTTP cache copies from before the no-store rule. An old full copy lasts until the app next runs on that computer |
| 1 | C (high) | 0 / 4 / 2 | Taken: an old copy with `lastName: null` no longer throws; tests for a blank and a null last name. Not taken: the Google account id in the Privacy line (the owner OK'd the wording); the date (still Dec 20 PT). Older: kids have no Log out, so "until Log out" is loose; the 1-hour sign-in cookie |
| 2 | A (fixes) | 1 / 3 / 0 | Finding 2 and the persist question fixed. Still open: the Privacy line read as if every kid's real name is kept; now scoped to Google students, in the page's own words. Taken: the Privacy date; the offline short name accepted and said; `lastName` cut like `initialOf` |
| 1 | A | 2 / 4 / 1 | Taken: the Privacy line changes; the last name's first letter is saved, so Frame's "Mia T." and the top bar's initials stay the same on first paint (fixes the Frame row and the initials nit); keeping the first name is said as a choice; no version bump or migration (the transform alone clears old copies); a first-paint row and test. Older (later): the sign-in cookie still works for up to an hour after the tab closes |

## The owner's OKs

- Plan: after Audit A's two rounds, the owner in the chat, Dec 20 ("Build the
  name fix"), with the Google-only Privacy wording.
