import React from "react";

// The Privacy page's words where family sign-up is off, so every student
// signs in with Google (production). The same rule as in Privacy.tsx: every
// line has to be true of the code on the day it ships. Families, badges and
// picked names aren't there, so nothing here speaks of them.

export const GOOGLE_LEAD =
  "This page is for grown-ups. It says what Show ME keeps about students, who can see it, and how to delete it.";

export const GOOGLE_SHORT = [
  "Students sign in with Google. We keep the first name, last name, email and account id that Google gives us.",
  "Scribbles reads every sentence before it can show in the Gallery. Scribbles is our name for whoever reads: a person at Show ME, computer models, or both.",
  "An approved sentence shows in the Gallery with the student's first name and the first letter of their last name. Anyone can open the Gallery.",
  "Show ME has no ads, and uses no tracking tools of its own.",
  "A student can delete their account on My sentences.",
];

// `sensePicks`: the line about sense words, where they light up
export const googleParts = (sensePicks: React.ReactNode) => [
  {
    id: "student",
    title: "What we keep about a student",
    body: (
      <ul>
        <li>The first name, last name, email and account id that Google gives us. We don&apos;t ask for a grade or an age.</li>
        <li>The sentences they write, and which sentences they liked.</li>
        <li>
          Earlier versions of a sentence that were looked at, and what was said about each. They stay until the account
          is deleted.
        </li>
        <li>
          Dates, counts and settings the app needs to work: the day they joined, when each sentence was written, which
          refreshers they have seen, which set of Tells they start at.
        </li>
        <li>The app sends no email. A person may answer if you write to us.</li>
      </ul>
    ),
  },
  {
    id: "write",
    title: "What students write",
    body: (
      <ul>
        <li>
          Scribbles reads every sentence before it can show in the Gallery. Scribbles is our name for whoever reads: a
          person at Show ME, computer models, or both.
        </li>
        <li>
          A sentence that is approved shows in the Gallery with the student&apos;s first name and the first letter of
          their last name. Anyone can open the Gallery. What the Gallery sends to a browser also holds the time the
          sentence was written or last changed.
        </li>
        <li>
          Students type their own words, so a student could type a full name or a school. A computer check may point
          out full names, addresses and phone numbers to Scribbles. No check catches everything.
        </li>
      </ul>
    ),
  },
  {
    id: "see",
    title: "Who can see what",
    body: (
      <ul>
        <li>Anyone can see the approved sentences in the Gallery.</li>
        <li>
          A few people who help run Show ME can see sentences that are waiting and ones that were decided, with the
          student&apos;s whole name.
        </li>
        <li>The person who runs Show ME can see everything we keep, emails too.</li>
      </ul>
    ),
  },
  {
    id: "helpers",
    title: "Computer helpers",
    body: (
      <>
        <p>
          Computer models may help Scribbles read, or may be Scribbles, and may decide what goes in the Gallery. They
          get the sentence the student typed and the sentence it answers. We don&apos;t tell them who wrote it. If a
          student types a name in a sentence, the model sees it.
        </p>
        {sensePicks}
      </>
    ),
  },
  {
    id: "companies",
    title: "Other companies",
    body: (
      <>
        <p>Show ME runs on these companies&apos; computers:</p>
        <ul>
          <li>
            Google: &quot;Sign in with Google&quot;, the server, the server&apos;s logs, and our mailbox. The server is
            in the United States. The logs keep account ids for a while, then Google deletes them.
          </li>
          <li>MongoDB Atlas: the database. Each night a copy of it is saved with Google, in case something breaks.</li>
          <li>Netlify: the website. Everything your browser sends to the server passes through it.</li>
          <li>Cloudflare: computer models may run there.</li>
          <li>Groq: a computer model may run there.</li>
          <li>One more computer, set up by the person who runs Show ME: other computer models may run there.</li>
          <li>Grafana: charts for the person who runs Show ME read the server&apos;s logs, with account ids.</li>
          <li>Google Fonts: your browser gets the page&apos;s letters from Google.</li>
          <li>
            GitHub: the person who runs Show ME makes reports there on how well the computer helpers do. Sentences may
            be read on GitHub&apos;s computers to count them. The reports don&apos;t show names or the sentences.
          </li>
        </ul>
        <p>
          Show ME has no ads, and uses no tracking tools of its own. What we keep goes only to the companies and
          computers on this page.
        </p>
      </>
    ),
  },
  {
    id: "device",
    title: "On your device",
    body: (
      <ul>
        <li>A sign-in cookie that lasts 1 hour.</li>
        <li>
          Words a student typed and hasn&apos;t sent yet. They are kept for that tab, not for good. They go when they
          are sent, or when the student presses Log out in that tab. If the hour runs out first, they stay until
          someone else signs in there. Closing the tab clears them too, unless the browser opens it again.
        </li>
        <li>Who is signed in, until Log out: their first name, the first letter of their last name, and their account id.</li>
        <li>
          When someone signs in, a mark in that tab with their account id, never a name. It lets a student do a quick
          reload without being asked who they are again. It goes when they log out or close the tab.
        </li>
        <li>A copy of the Gallery, so it opens fast, and a list of which approved sentences were already cheered for.</li>
        <li>&quot;Sign in with Google&quot; may set Google&apos;s own cookies.</li>
      </ul>
    ),
  },
  {
    id: "deleting",
    title: "Deleting",
    body: (
      <ul>
        <li>
          <strong>Delete my account</strong> on My sentences. Nothing changes for 7 days, and the student can press
          &quot;Keep my account&quot;. If we haven&apos;t finished checking a sentence of theirs by then, the account
          waits for it, up to 30 more days. Then their account, their sentences and their likes are deleted, and their
          sentences leave the Gallery.
        </li>
        <li>
          One thing is kept: any sentence still waiting to be checked when the account is deleted, or one a person still
          has to look at, and sometimes earlier words of it. They stay with no name on them until the sentence is decided, then they are deleted.
        </li>
        <li>
          What is deleted here stays in the nightly copies, usually for up to 9 days, or longer while we fix a problem.
          Then those copies are deleted too.
        </li>
        <li>The server&apos;s logs still hold account ids until they run out.</li>
        <li>There is no button to delete one sentence.</li>
      </ul>
    ),
  },
  {
    id: "write-to-us",
    title: "If you write to us",
    body: (
      <ul>
        <li>
          Your email address, the name on your email and what you wrote stay in our mailbox, which is with Google,
          until we delete them. You can ask us to delete your emails.
        </li>
        <li>
          Please tell us which email the student signs in with, so we can find the account. Please leave out their
          school. We don&apos;t need it.
        </li>
        <li>
          Before we delete something or tell you about an account, we write to the email it was signed up with and wait
          for an answer from there. That may be the student&apos;s own email, so you may need to answer it together.
        </li>
      </ul>
    ),
  },
  {
    id: "changes",
    title: "Changes",
    body: <p>This page was last changed on January 2, 2027.</p>,
  },
];
