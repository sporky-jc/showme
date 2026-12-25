# Plan: a late save never puts a sentence in the next student's list

## Size

Big, because it's about one child's writing on another child's screen (kids'
safety). The change itself is a few lines in one file, with no new screen.

## Goal

When a save's answer comes after its student has left the page, and nobody or
someone else is signed in there now, the sentence stays out of the list on
the screen. The server has it either way: only what this page shows changes.

Today a late answer adds the sentence to whatever list is there, or takes the
place of the next student's own sentence for the same day, until that list is
loaded again.

The same goes for a kid's login. A kid's save that comes back refused starts
a new session for that kid by itself. Today it does so even when they have
left and the next kid is there, and then the next list that loads is the
first kid's. After this, a save never signs in a kid who left.

How we'll know it worked after merge: the new tests, and QA Wolf's staging run
(it has flows for writing, editing, double clicks and a shared device).

## What changes

- `client/src/actions/usersentences.ts`: `createSentence`, `editSentences` and
  `pickFrame` note who is signed in when they send. The answer goes into the
  list only if the same student is still there. `getUserSentences`, in the same
  file, already does this. The same goes for the list `createSentence` loads
  when the day was already sent (409), and its answer then carries no sentence.
- `client/src/api/interceptors.ts`: a refused kid's save starts a new session
  only while that kid is still on the screen, checked just before the tap. If
  they left while the tap was on its way, that session is ended again, and the
  save isn't sent. It answers "ask for the words", as for a device that can't
  renew; their draft stays.
- `client/src/api/index.ts`: remembers while a log-out is on its way, so
  someone who is leaving counts as gone.
- `client/src/pages/Write.tsx`: the same rule after typed secret words. If the
  kid left while they were checked, that login ends and nothing is sent.
- What each action answers to its page stays "saved" when it was saved, so the
  page still clears that student's kept draft.
- Tests: `client/src/actions/usersentences.test.ts`,
  `client/src/api/interceptors.test.ts`, `client/src/pages/Write.test.tsx`.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A saved sentence, an edit and a picked frame show in the list at once | New tests; `Write.test.tsx`, `Frame.test.tsx` | Yes |
| A day already sent (409) still loads the list and shows the sentence there | New test; `Write.test.tsx` | Yes |
| A kid whose login is renewed in the middle of a save still gets it in their list | The kid save tests in `Write.test.tsx` and `api/interceptors.test.ts` | Yes |
| Another kid signed in from another tab, with this page still the first kid's: their save is still renewed (403 `wrongWriter`) | `api/interceptors.test.ts` | Yes |
| The kept draft is cleared once the sentence is saved, and not before | `Write.test.tsx`; the diff | Yes |
| No words, names, looks or server code change | The diff | Yes |

## Tools

Defaults. The `security-auditor` agent looks at the built change (no path in
CLAUDE.md's scan list is touched).

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 1 important: a refused save signs a kid who left back in, so their list can load under the next kid. 1 nit: a wrong test file named. 3 older, outside the goal | Important: in the goal now, with tests. Nit: fixed. Older: listed for the owner |
| 1 | C: the code (fresh agent, high) | 1 important: a login that comes back while the kid is still logging out was kept. 2 nits, both very rare. 1 older (fails safe) | Important: fixed, with a test. Nits: left; told the owner |
| 1 | Security look (`security-auditor`) | 1 important: the same one. 1 older: secret words typed just before leaving could still sign the kid in and send. 1 nit: the same as above | Both fixed, with tests |
| 2 | C and the security look, the fixes only | None new. The gaps are closed in every order of answers tried | Nothing to do |

## The owner's OKs

- Plan: the owner asked for this fix (Dec 25); the standing permission of
  Dec 17 covers building after Audit A.
- Mockup: none, no screen changes.
