# Show ME

> Show ME is used as a tool to help students write vivid and exciting sentences. Each day of the challenge, students will be given a different simple tell sentence. The goal is for the student to formulate and come up with a more descriptive sentence. Show ME will keep track of the submitted sentences, and students can edit them at any time.

> Live website [_here_](https://show-me-not-tell.netlify.app/).

## Table of Contents

- [General Info](#general-information)
- [Technologies Used](#technologies-used)
- [Features](#features)
- [Screenshots](#screenshots)
- [Project Structure](#project-structure)
- [Setup](#setup)
- [How Changes Go Live](#how-changes-go-live)
- [Project Status](#project-status)
- [Room for Improvement](#room-for-improvement)

## General Information

- As a tutor, my goal is to help students achieve greater heights in their English class. One way to do this is to write better and more descriptively rather than simply and plainly. Before creating this web app, my students had to keep track of their sentences in a standard paper notebook. The paper notebook would eventually get lost, and it was hard to keep track of what their sentences were. In order to make this exercise more steamlined and efficient, creating a web app was the way to go.

## Technologies Used

- Client (`client/`): React, Redux with redux-persist, React Router, Bootstrap, built with Vite and hosted on Netlify
- Backend (`backend/`): Node.js, Express and Mongoose (MongoDB Atlas), running on Firebase Cloud Functions
- Tests: Vitest in both halves, plus QA Wolf's end-to-end tests on staging

Exact versions are listed in each folder's `package.json`.

## Features

- Login with school google account (every student has a school Google account)
- A Write page where students show today's Tell sentence, with Scribbles the pencil cheering them on and giving tips, and a My sentences page to follow and edit them
- Teachers approve each show sentence or send it back to try again, longest wait first
- Approved sentences appear in the class gallery, where classmates can like them

## Screenshots

![Home Page](./img/homepage.PNG)

![Write page](./img/MyPage.PNG)

![Teacher page](./img/AdminPage.PNG)

![Class gallery](./img/Collections.PNG)

## Project Structure

- `client/`: the website (React), built and hosted by Netlify
- `backend/`: the API the website calls (Express on Firebase Cloud Functions)
- `.github/`: the GitHub Actions workflows that test every change, deploy staging and promote to production
- `img/`: the screenshots above

Each half has its own `package.json`, so run npm commands inside `client/` or `backend/`.

## Setup

Backend (runs in the Firebase emulator):

`cd backend`

`npm install`

`npm start` (turns the TypeScript into JavaScript in `lib/`, then starts the emulator)

While it runs, `npm run build:watch` in a second terminal rebuilds on every save, and the emulator reloads the new code.

The server sends every answer through the API contract (`backend/contract/api.ts`), and a stored document that doesn't fit it makes the request sending it fail. Before deploying a change to the contract's answers, `npm run check:contract` checks the practice database's data against it, and `npm run check:contract:production` the real one. Both only read, and print counts and field names, never what's stored.

Client (http://localhost:3000, which forwards `/api` calls to the emulator):

`cd client`

`npm install`

`npm start`

The client's types come from the backend's API contract (`backend/contract/api.ts`), so `npm run typecheck` in `client` needs the backend's packages installed as well (`npm install` in `backend`, above).

## How Changes Go Live

1. A pull request into `staging` runs both halves' type check, tests and build, plus the client's lint, and gets a Netlify deploy preview that uses the staging backend.
2. Merging it deploys both halves to staging. Once the staging site and backend both run the merged commit, QA Wolf tests it.
3. "Promote to production" (in the Actions tab) checks that QA Wolf greenlit that commit, then deploys the backend and the site from it.

QA Wolf's flows sign in on staging through a test-only login (`backend/controllers/testLogin.ts`, shut on production). It takes short-lived passes signed with the `TEST_LOGIN_KEY` GitHub secret, which QA Wolf never sees. GitHub keeps a fresh 24-hour pass in QA Wolf's staging environment (the "Refresh QA Wolf's test-login pass" workflow, scheduled hourly but run by GitHub every few hours, and after each staging deploy), and gives each deployment's runs their own. If QA Wolf's sign-in flows fail with "Invalid test login secret", run that workflow from the Actions tab (GitHub also turns scheduled workflows off after 60 days without repository activity; the Actions tab offers to turn it back on). Generate `TEST_LOGIN_KEY` with `openssl rand -hex 32` or similar: at least 32 letters, digits, `_` or `-`.

## Testing by hand

Google won't sign anyone in on a pull request's preview (each preview has a new address), so previews and the staging site have a tester sign-in at `/tester`. Production's build leaves the page out, and production's backend refuses the test login.

1. Copy the pass from QA Wolf: Chi Sandbox workspace, the staging environment's variables, `TEST_LOGIN_SECRET`. It lasts up to 24 hours.
2. Open `/tester` on the staging site, or on a preview of a change you made yourself. A preview runs that pull request's own code, so never type the pass on a preview of someone else's pull request.
3. Paste the pass and press "Sign in as tester parent" or "Sign in as tester student". "Start clean" first removes that tester's own sentences and kids.

The repo is public: never put the pass in chat, a pull request, an issue or a commit. Never set `VITE_TESTER_LOGIN` in Netlify's dashboard for all contexts; `client/netlify.toml` turns it on for previews and branch deploys only.

What testers share and can't check:

- QA Wolf's test teacher sees one queue of every test account's sentences, so a QA Wolf run may approve, send back or pause a tester's work partway through a check. Test when QA Wolf isn't running.
- Scribbles never reviews test accounts' sentences, no refresher opens by itself for a tester, and test kids have no writing limit.

## Project Status

Project is: _in progress_

## Room for Improvement

To do:

- Create content to guide students how to do it even if they are not my students
- 'LIKE' feature where students can like other students' sentences
