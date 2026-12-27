import React, { useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import PrivacyLink from "../components/PrivacyLink";
import { CONTACT_EMAIL } from "../contact";
import type { RootState } from "../reducers/types";

// The Terms page's words (tasks/claude-terms-page-plan.md). The same rule as
// the Privacy page's: every line has to be true of the code on the day it
// ships, whether family sign-up is on or off. It is not how a grown-up says
// yes for a student: family sign-up asks a parent, but can't check who
// they are.
const KIDS = [
  "If you are under 13, ask a parent or teacher before you sign in.",
  "Write your own words. Don't copy someone else's.",
  "Be kind. Don't be mean or rude about anyone.",
  "Keep private things out: last names, your school, addresses, emails and phone numbers.",
  "Write as yourself. Don't use another kid's name or badge.",
  "If something worries you, tell a grown-up you trust. You can do that any time.",
];

const GROWN_UPS: { title: string; lines: string[] }[] = [
  {
    title: "Who can use Show ME",
    lines: [
      "Show ME is free. One person runs it. It is made for students in grades 4 to 7.",
      "A student under 13 needs a parent or their school to say yes first.",
      "Show ME doesn't check a student's age. We can't be sure that a grown-up said yes, or that it was the student's parent. Making sure is up to you.",
    ],
  },
  {
    title: "What students write",
    lines: [
      "What a student writes stays theirs.",
      "You let us keep it, check it, and show approved sentences in the Gallery, where anyone can read them. The Privacy page says which name shows, and which companies help.",
      "Deleting the account takes its sentences out of the Gallery after 7 days, or up to 30 days more if one is still being checked. To take one down sooner, write to us.",
    ],
  },
  {
    title: "What we may do",
    lines: [
      "We may send a sentence back, or take it out of the Gallery.",
      "If someone keeps breaking these rules, we may delete their account.",
      "We may change Show ME, or stop it.",
    ],
  },
  {
    title: "What we can't promise",
    lines: [
      "Computer models may help Scribbles read, or may be Scribbles, and may decide what goes in the Gallery. They make mistakes. So do people.",
      "Show ME may be down, or lose something. Keep your own copy of writing you care about.",
    ],
  },
  {
    title: "Changes",
    lines: ["If these terms change, this date changes too: December 26, 2026."],
  },
];

const Lines = ({ lines }: { lines: string[] }) => (
  <ul>
    {lines.map((line) => (
      <li key={line}>{line}</li>
    ))}
  </ul>
);

// The Terms page: the rules for students, then the ones for grown-ups. All
// of it is open, so nothing is missed. It looks and prints like the Privacy
// page (paper-privacy in paper.css), and asks the server for nothing.
const Terms = () => {
  const user = useSelector((state: RootState) => state.user);

  // As on the Privacy page: start at the top, on the page's name
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    title.current?.focus({ preventScroll: true });
  }, []);

  return (
    <div className="paper-privacy">
      <h1 className="paper-privacy__title" ref={title} tabIndex={-1}>
        Terms
      </h1>
      <p>These are the rules for using Show ME.</p>

      <section className="paper-privacy__short" aria-labelledby="terms-students">
        <h2 id="terms-students">For students</h2>
        <Lines lines={KIDS} />
      </section>

      <section className="paper-terms__grown-ups" aria-labelledby="terms-grown-ups">
        <h2 id="terms-grown-ups">For grown-ups</h2>
        <p className="paper-terms__danger">
          Nobody watches Show ME all day. If a kid is in danger, call your local emergency number.
        </p>
        {GROWN_UPS.map(({ title: name, lines }) => (
          <React.Fragment key={name}>
            <h3>{name}</h3>
            <Lines lines={lines} />
          </React.Fragment>
        ))}
      </section>

      <p>Grown-ups can write to us with questions:</p>
      <p>
        <a href={`mailto:${CONTACT_EMAIL}`} className="paper-privacy-link paper-privacy__email">
          {CONTACT_EMAIL}
        </a>
      </p>
      {/* A kid signed in with a badge gets no link to the Privacy page */}
      {user.role !== "kid" && (
        <p>
          To see what we keep, open <PrivacyLink />
        </p>
      )}
    </div>
  );
};

export default Terms;
