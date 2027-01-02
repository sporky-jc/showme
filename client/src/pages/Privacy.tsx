import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { getFeatures } from "../actions/features";
import PageLoading from "../components/PageLoading";
import { useFeature } from "../features";
import type { AppDispatch, RootState } from "../reducers/types";
import { GOOGLE_LEAD, GOOGLE_SHORT, googleParts } from "./privacyGoogle";
import { CONTACT_EMAIL } from "../contact";

// One part of the page: its name, and what it says
type Part = { id: string; title: string; body: React.ReactNode };

// Models pick out sense words only where sense highlights are on (never in
// production, see features.ts), so the page says so only there
const SensePicks = () =>
  useFeature("senseHighlights") ? (
    <p>
      For sentences already in the Gallery, computer models may also pick out the sense words that light up there.
      Those picks are not checked.
    </p>
  ) : null;

// The Privacy page's words. Every line has to be true of the code on the day
// it ships: a change to what is kept, logged, sent to another company or left
// on a device changes this file too. It promises only that Scribbles reads
// every sentence, never that a person reads or decides
// (tasks/claude-privacy-scribbles-plan.md).
// These are the words while family sign-up is on; privacyGoogle.tsx has the
// others. A change here may be needed there too.
const PARTS: Part[] = [
  {
    id: "kid",
    title: "What we keep about your kid",
    body: (
      <>
        <p>We never ask for your kid&apos;s real name, email, grade or age.</p>
        <ul>
          <li>A name the app picks, like Brave Otter.</li>
          <li>Three secret words the app picks. We keep them readable, so you can look them up on My kids.</li>
          <li>An id the app makes, and which family they are in.</li>
          <li>The sentences they write, and which sentences they liked.</li>
          <li>
            Earlier versions of a sentence that were looked at, and what was said about each. They stay until the kid
            is removed, or their account is deleted.
          </li>
          <li>For each device that knows them, a scrambled key and the day it stops working.</li>
          <li>
            When you get a start code on My kids: a scrambled copy of it, which kids it is for, whether the device will
            remember them, and when it stops working. A code works for 30 minutes at most. What we keep about it goes
            when it is used. If nobody uses it, it goes when you get a new code for the same kid, or any new code after
            it has run out.
          </li>
          <li>
            Dates, counts and settings the app needs to work: the day they joined, when each sentence was written,
            wrong sign-in tries, which refreshers they have seen, which set of Tells they start at.
          </li>
        </ul>
      </>
    ),
  },
  {
    id: "you",
    title: "What we keep about you",
    body: (
      <>
        <p>If you signed up here as a parent:</p>
        <ul>
          <li>Your email and your Google account id. No name and no picture.</li>
          <li>The day you signed up, and your family and its code.</li>
          <li>The day you said yes for your kids, and which words you read then. My kids shows you both. Parents who signed up before we saved this have no day there.</li>
          <li>
            We ask what year you were born to check that you are a grown-up. We don&apos;t keep or send your answer.
          </li>
          <li>The app sends no email. A person may answer if you write to us.</li>
        </ul>
      </>
    ),
  },
  {
    id: "write",
    title: "What kids write",
    body: (
      <ul>
        <li>
          Scribbles reads every sentence before it can show in the Gallery. Scribbles is our name for whoever reads: a person at Show ME, computer models, or both.
        </li>
        <li>
          A sentence that is approved shows in the Gallery with your kid&apos;s picked name. Anyone can open the
          Gallery. What the Gallery sends to a browser also holds the time the sentence was written or last changed.
        </li>
        <li>
          &quot;Keep this notebook private&quot; on My kids is about a shared device: a brother or sister must type
          the secret words. It does not keep approved sentences out of the Gallery.
        </li>
        <li>
          Kids type their own words, so a kid could type a real name or a school. A computer check may point out full
          names, addresses and phone numbers to Scribbles. No check catches everything.
        </li>
        <li>
          My kids doesn&apos;t show you your kid&apos;s sentences yet. With their secret words you can sign in as them
          and read their notebook.
        </li>
      </ul>
    ),
  },
  {
    id: "see",
    title: "Who can see what",
    body: (
      <ul>
        <li>
          A few people who help run Show ME can see waiting sentences and ones just decided, with the picked name and
          a short family tag.
        </li>
        <li>
          The person who runs Show ME also sees the picked names of the kids in a family, and can pause a family.
        </li>
        <li>
          Anyone who has your family&apos;s code can see your kids&apos; picked names. The code is on every badge.
          &quot;New badge code&quot; on My kids makes a new one.
        </li>
        <li>Anyone using a device that knows your kid sees their picked name.</li>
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
          get the sentence your kid typed and the sentence it answers. We don&apos;t tell them who wrote it. If your kid
          types a name in a sentence, the model sees it.
        </p>
        <SensePicks />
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
            Google: &quot;Sign in with Google&quot;, the server, the server&apos;s logs, and our mailbox. The server is in the
            United States. The logs keep account ids for a while, then Google deletes them.
          </li>
          <li>MongoDB Atlas: the database. Each night a copy of it is saved with Google, in case something breaks.</li>
          <li>Netlify: the website. Everything your browser sends to the server passes through it.</li>
          <li>
            Cloudflare: computer models may run there. The sign-up page asks Cloudflare to check that you are a
            person. For that, your browser talks to Cloudflare, which sees your internet address and facts about your
            browser.
          </li>
          <li>Groq: a computer model may run there.</li>
          <li>One more computer, set up by the person who runs Show ME: other computer models may run there.</li>
          <li>Grafana: charts for the person who runs Show ME read the server&apos;s logs, with account ids.</li>
          <li>Google Fonts: your browser gets the page&apos;s letters from Google.</li>
          <li>
            GitHub: the person who runs Show ME tests the computer helpers and gathers sense words there. Sentences
            are read on GitHub&apos;s computers. Short pieces of them can stay in its notes, and single words kids
            wrote can be saved with the app&apos;s code.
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
          If you say a device is yours, or start your kid on this one from My kids, a cookie that lets your kids tap their name. It holds app-made ids and keys,
          never a name. It stops working after a year, or 30 days if a kid set it up, counted from its last use.
          &quot;Sign out on every device&quot; on My kids ends it at once.
        </li>
        <li>
          On that device, a mark that says &quot;yes, a kid writes here&quot;, never who. It tells the home page to ask
          for the picked names. It goes the next time Show ME finds that no kid is known there.
        </li>
        <li>
          Words your kid typed and hasn&apos;t sent yet. For a student who signs in with Google, they are kept for that
          tab, not for good. They go when they are sent, or when the student presses Log out in that tab. If the hour runs
          out first, they stay until someone else signs in there. Closing the tab clears them too, unless the browser
          opens it again.
        </li>
        <li>
          Who is signed in, until Log out: their account id and, for a kid, their picked name. For a student who signs
          in with Google, it&apos;s their account id, first name and the first letter of their last name.
        </li>
        <li>
          When someone signs in, a mark in that tab with their account id, never a name. It lets a student do a quick
          reload without being asked who they are again. It goes when they log out or close the tab.
        </li>
        <li>A copy of the Gallery, so it opens fast, and a list of which approved sentences were already cheered for.</li>
        <li>If someone answers the birth-year question as a kid, a mark that lasts one day.</li>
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
          <strong>Remove a kid</strong> on My kids. Nothing changes for 7 days, and you can press &quot;Keep&quot;.
          Then the kid, their sentences and their likes are deleted, and their sentences leave the Gallery.
        </li>
        <li>
          <strong>Delete my account</strong> on My kids. Nothing changes for 7 days, and you can press
          &quot;Keep&quot;. Then your kids, your family and your account are deleted. For 30 days after that we keep a
          scrambled copy of your Google account id, so the account can&apos;t sign up again in that time. The copy
          holds nothing else.
        </li>
        <li>
          <strong>Delete my account</strong> on My sentences, for students who sign in with Google. Nothing changes for
          7 days, and they can press &quot;Keep my account&quot;. If we haven&apos;t finished checking a sentence of
          theirs by then, the account waits for it, up to 30 more days. Then their account, their sentences and their
          likes are deleted, and their sentences leave the Gallery. We keep no scrambled copy.
        </li>
        <li>
          One thing is kept: a sentence that worried our checks and that a person still has to look at, and sometimes
          earlier words of it. They stay with no name on them until the sentence is decided, then they are deleted. For
          a student who signs in with Google, that is also any sentence still waiting when their account is deleted.
        </li>
        <li>
          What is deleted here stays in the nightly copies, usually for up to 9 days, or longer while we fix a
          problem. Then those copies are deleted too.
        </li>
        <li>The server&apos;s logs still hold account ids until they run out.</li>
        <li>Short pieces and single words already saved on GitHub also stay.</li>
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
        <li>Please leave out your kid&apos;s real name, their school and their secret words. If your kid has a picked name, like Brave Otter, use that.</li>
        <li>
          Before we delete something or tell you about an account, we write to the email it was signed up with and
          wait for an answer from there. That is how we check it is yours.
        </li>
      </ul>
    ),
  },
  {
    id: "google",
    title: "Students who sign in with Google",
    body: (
      <p>
        Some students signed in with Google before families could sign up. For them we keep the first name, last name,
        email and account id that Google gives us. The Gallery shows their first name and the first letter of their
        last name. A few people who help run Show ME can see the whole name. We keep all of this until they delete their
        account on My sentences. That takes 7 days, and up to 30 days more if a sentence is still being checked.
      </p>
    ),
  },
  {
    id: "changes",
    title: "Changes",
    body: <p>This page was last changed on January 2, 2027.</p>,
  },
];

// The Privacy page, for grown-ups: what Show ME keeps, who can see it, and
// how to delete it. Words only: it asks the server for nothing, and loads
// nothing from anywhere else. Each part opens with its own button.
const Words = ({ families }: { families: boolean }) => {
  // Which parts are open. All start shut, so the list of parts fits a screen.
  const [open, setOpen] = useState<Record<string, boolean>>({});

  // The links to this page sit at the foot of other pages, and the app keeps
  // its place on a move: start at the top, on the page's name
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);

  const parts = families ? PARTS : googleParts(<SensePicks />);

  return (
    <div className="paper-privacy">
      <h1 className="paper-privacy__title" ref={title} tabIndex={-1}>
        Privacy
      </h1>
      <p>
        {families
          ? "This page is for grown-ups. It says what Show ME keeps about you and your kids, who can see it, and how to delete it."
          : GOOGLE_LEAD}
      </p>
      <p>One person runs Show ME. To ask a question, or to ask us to delete something, write to:</p>
      <p>
        <a href={`mailto:${CONTACT_EMAIL}`} className="paper-privacy-link paper-privacy__email">
          {CONTACT_EMAIL}
        </a>
      </p>

      <section className="paper-privacy__short" aria-labelledby="privacy-short">
        <h2 id="privacy-short">The short of it</h2>
        {families ? (
          <ul>
            <li>We never ask for your kid&apos;s real name, email, grade or age.</li>
            <li>
              Scribbles reads every sentence before it can show in the Gallery. Scribbles is our name for whoever reads: a person at Show ME, computer models, or both.
            </li>
            <li>An approved sentence shows in the Gallery with a picked name. Anyone can open the Gallery.</li>
            <li>Show ME has no ads, and uses no tracking tools of its own.</li>
            <li>You can remove a kid or delete your account on My kids.</li>
            <li>A student who signs in with Google can delete their account on My sentences.</li>
          </ul>
        ) : (
          <ul>
            {GOOGLE_SHORT.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        )}
        <p>The parts below say the rest. Press a part to open it.</p>
      </section>

      {parts.map(({ id, title, body }) => {
        const isOpen = open[id] === true;
        return (
          <section key={id} className="paper-privacy__part">
            <h2>
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={`privacy-${id}`}
                onClick={() => setOpen((was) => ({ ...was, [id]: !isOpen }))}
              >
                <span>{title}</span>
                <span className="paper-privacy__mark" aria-hidden="true">
                  {isOpen ? "−" : "+"}
                </span>
              </button>
            </h2>
            {/* A shut part is hidden on screen; paper.css prints every part */}
            <div id={`privacy-${id}`} className="paper-privacy__body" hidden={!isOpen}>
              {body}
            </div>
          </section>
        );
      })}
    </div>
  );
};

// The features couldn't be asked, so which words are true isn't known:
// better none than the wrong ones
const NoAnswer = () => {
  const dispatch = useDispatch<AppDispatch>();
  const [trying, setTrying] = useState(false);
  const tryAgain = async () => {
    if (trying) return;
    setTrying(true);
    await dispatch(getFeatures());
    setTrying(false);
  };
  return (
    <div className="paper-privacy">
      <h1 className="paper-privacy__title">Privacy</h1>
      {!trying && <p role="alert">We couldn&apos;t load this page. Check your internet connection, then try again.</p>}
      <p role="status">{trying && "Loading..."}</p>
      <button type="button" className="paper-btn paper-btn--action" aria-disabled={trying || undefined} onClick={tryAgain}>
        Try again
      </button>
    </div>
  );
};

// Which words are true depends on whether family sign-up is on, so the page
// waits for that answer
const Privacy = () => {
  const { featuresKnown, featuresAnswered } = useSelector((state: RootState) => state.session);
  const families = useFeature("classCodes");
  if (featuresKnown) return <Words families={families} />;
  return featuresAnswered ? <NoAnswer /> : <PageLoading />;
};

export default Privacy;
