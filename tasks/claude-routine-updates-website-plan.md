# Plan: the small routine library updates

## Size

Normal: almost no code of ours changes, but the website's page links, its
store and the tool that builds it do.

## Goal

The website and the backend run on current versions, so the next security fix
is a small step. Nothing kids or teachers see changes.

How we'll know it worked after merge: staging's checks and deploy pass, QA
Wolf's staging run passes, and Dependabot's own pull request shrinks to what
we left out.

## What changes

Two pull requests, one for each half. Only versions out for at least a week,
the same wait `.github/dependabot.yml` sets.

1. **Website** (this branch). Sent to the browser: `@reduxjs/toolkit` 2.14.0
   to 2.16.0 (with `immer` 11.2.9 to 11.2.15) and `react-router` 8.5.1 to
   8.5.5. Build and test tools only: `vite` 8.3.8 to 8.4.4 (with `rolldown`
   1.2.18 to 1.5.1), `vitest`, `jsdom`, `eslint`, `typescript-eslint`,
   `globals`, `tsx`, `@vitejs/plugin-react`, `@testing-library/user-event`,
   the type packages, and the small helpers of these.
   One test changes: `jsdom` 31.1 added `matchMedia`, as a 1024px wide
   screen. The Welcome test "on a phone..." had counted on it being missing,
   so it now says that it's on a phone.
2. **Backend**: its own pull request, with its own list.

Not in these: `three` (17 versions at once, so by itself, with a close look
at Scribbles), `compromise` (it helps find names, so it needs its own scores),
and the major updates of libraries we list ourselves.

## Must not change

| Must not change | How it's checked | Done |
|---|---|---|
| The pages look the same | Home, About, Films and Write, signed out, wide and phone, on the old and new built site: the pictures match exactly. Signed-in pages: the same built CSS, and QA Wolf on the preview | Pictures yes; QA Wolf in the pull request |
| The styles | The built CSS file is the same, byte for byte | Yes |
| The oldest browsers the site works on | The browser list inside `vite` is the same before and after | Yes |
| Each page's code still starts early, and no file is missing | The built `index.html` differs only in four files now folded into the main one; no failed requests when opening the pages | Yes |
| Links, sign-in, saving and the Gallery work | All client tests; QA Wolf on the preview | Tests yes; QA Wolf in the pull request |
| No library is added that runs a script at install | The diff of `package-lock.json` | Yes |

## Tools

Defaults.

## Audit log

| Round | Audit | Findings (important / nit / older) | What was done |
|---|---|---|---|
| 1 | A: the plan (fresh agent) | 0 important. 2 nits: the picture check named too many pages, and "major updates" was too broad | Both fixed |
| 1 | C: the change (fresh agent, medium) | 0 important. 1 nit: `vite` now warns that three imports in `vite.config.ts` need file endings before a later major version | Left for that update |

## The owner's OKs

- Plan: the owner asked for these updates (Dec 25); the standing permission of
  Dec 17 covers building after Audit A.
- Mockup: none, no screen changes.
