# Plan: a sign-in that can't open the page says so

## Size

Normal: it changes what the sign-in box does and shows, in the client only.
About 110 lines of app code; tests and this plan bring it past 300.
Nothing in `backend/`.

## The problem

Every sign-in has two steps: the server says yes, then the page asks "who is
signed in?". If the second step fails, `fetchUser` keeps quiet, the box
closes, and the page still says "Sign in". Nobody is told.

Made to happen in a browser (a kid taps their name; the second answer is
dropped, a server fault, or "nobody"): all three times the box closed, the
page still said "Sign in", and there was no message.

## Goal

The box stays open and says so in plain words, with a Try again button. Try
again only asks "who is signed in?" once more. So nothing is typed twice, and
a number that works only once isn't sent again.

How we'll know it worked after merge: QA Wolf's staging run passes (normal
sign-ins). The failure itself is covered by tests and a browser look with a
pretend server.

## What changes

- `client/src/actions/user.ts`: `fetchUser` answers how it went: `"nobody"`
  (a 401), `"failed"` (any other error, or no answer), or `"done"`. An answer
  dropped on purpose (the page asked again, or they logged out) is `"done"`,
  as today. It still never throws, and its other callers ignore the answer.
- `client/src/pages/Login.tsx`: `signIn` and `kidIn` share one ending.
  - `"done"`: close, then go where today's rules say.
  - `"failed"`: the box shows a new step in place of the ways in: its own
    heading and line, **Try again** and Not now. Try again asks only "who is
    signed in?".
  - `"nobody"`: the sign-in didn't hold, so asking again can't help. The same
    step says "That didn't work. Sign in again." with a **Sign in again**
    button. It opens the ways in afresh (a new `WaysIn`, so no button is left
    stuck).
  - Feature off: Google's box is hidden under the step, never removed, as
    Google draws its button only once.
- The step, for a keyboard and a screen reader:
  - The line gets the keyboard when the step opens and after every failure,
    so it is read each time. No `role="alert"` too, or it's read twice.
  - While trying, the button stays in place with `aria-disabled` (with a
    style for it), more presses do nothing, and a status box that is already
    there says "Signing you in…".
  - The line makes sense without the heading. The `p:focus` outline rule
    covers it.
  - The step's heading keeps the id `signin-title`, which names the box.
  - Sign in again puts the keyboard on the greeting.
- Not now, Close, Escape and a press outside close the box, also during a
  retry. After that, a late answer to the retry closes nothing and moves
  nobody. They may still be signed in on the server, as they are today: the
  next page load shows them.
- `client/src/pages/TesterLogin.tsx` (staging and previews only): anything but
  `"done"` says its own "That didn't work. Try again." and stays put. The pass
  is cleared only on `"done"`.
- Works with the `classCodes` feature on or off.

Words (option B): "One more try!" / "You're signed in, but we couldn't open
your page. Try again. If it still won't open, check your internet
connection."

Left as they are (older): on Write, a 401 at the second step signs the student
on screen out of the page; an answer that isn't a user (a school filter's
page) counts as a sign-in; closing the box during the first try doesn't stop
it.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| A good sign-in closes the box and lands where it does today (Today, My kids, or the page it started on) | Today's `Login.test.tsx`, unchanged | Yes: today's tests pass, none edited |
| A refused sign-in says the server's own words, and wrong words or a paused family say theirs | Same | Yes |
| "Is this your family's computer or tablet?": closing it still lets the kid in | Same; new test: if that fails, the box stays with the new step | Yes |
| A one-time number is sent once | New test: Try again sends no second `/auth/number` | Yes |
| Someone who logs out, or a page that asks again, is never brought back by a late answer | `AreYou.test.tsx` unchanged; `lateAnswers.test.ts` with a types-only edit | Yes |
| The check when the page opens, after a save, and when a kept page comes back stay quiet | Their tests, unchanged | Yes |
| Names QA Wolf finds: "Sign in", "Not now", "Close", the greeting, the ways in | Not touched; QA Wolf on the preview | Unchanged. New names only in the new step: "One more try!", "Sign in again". QA Wolf: to do |
| Google's button is still there after a failed try (feature off) | New test: failed, Try again, 401, Sign in again, and the button shows | Yes |
| No button is left stuck | New tests: `"nobody"` after a name tap, secret words, a number and the computer question, then Sign in again works | Yes |
| The keyboard is never lost | New tests: on the line after failures one and two; two quick presses ask once; never on the page itself; on the greeting after Sign in again | Yes, and by keyboard in a browser |
| 320px wide with 200% text: no sideways scroll, nothing covered | A browser look | Yes: nothing covered, no sideways scroll |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A (plan) | 2 important: "nobody" left a kid's button stuck with no message; a test's types would break. 5 nits. 2 older | Both fixed in the plan. All 5 nits taken. The 2 older are listed as left |
| 1 | B (mockups) | 1 important, option C only: it would send a one-time number twice. 4 nits | C is shown but not recommended. All 4 nits taken: new words, a late answer after closing moves nobody |
| 2 | A (the fixes) | All 7 fixed, none breaks the list. 2 new nits | Both taken: the box keeps its name, and Sign in again keeps the keyboard |
| 1 | C (code; accessibility) | No important ones. 5 nits. 3 older | All 5 taken: a Google answer that comes by itself keeps the keyboard; a second failure is read again in Safari; unneeded lines gone; the tester box isn't marked wrong; a test moved. Older, left: the keyboard has no place while a first try is slow; buttons have no edge in high contrast mode; "Yes, it's ours" then Close can finish the sign-in twice |
| 2 | C (the fixes) | All 5 fixed, none breaks the list. 2 new nits | Left: both need Google to answer twice in one sign-in |

## The owner's OKs

- Plan: Dec 25, in chat ("Plan OK, use B")
- Mockup: https://claude.ai/artifact/KouuQN8eSJXUjCGS5bAcTr (private). Pick: B, Dec 25
