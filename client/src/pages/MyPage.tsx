import React, { useRef, useState } from "react";
import { Link } from "react-router";
import { useSelector } from "react-redux";
import PageLoading from "../components/PageLoading";
import Scribbles from "../scribbles";
import { JoinedLine, JoinedStamp } from "../components/GalleryJoined";
import { useNewApprovals } from "../components/useNewApprovals";
import { LeavingFoot, LeavingNote } from "../components/Leaving";
import { useLeaving } from "../components/useLeaving";
import SignInPrompt from "../components/SignInPrompt";
import { standing } from "../components/standing";
import { useStudentData } from "../components/useStudentData";
import * as config from "../config";
import type { RootState } from "../reducers/types";
import { dayOf, nextDay } from "../days";
import { withoutAsk } from "../tells";

// My sentences: everything the signed-in student has written, newest first,
// each on a paper note colored by where it stands, with the way to change
// it. Writing happens on the Write page.
function MyPage() {
  const tellSentences = useSelector((state: RootState) => state.tellsentences);
  const user = useSelector((state: RootState) => state.user);
  const userSentences = useSelector((state: RootState) => state.usersentences);
  const signedIn = Object.keys(user).length !== 0;

  const { loaded, retry } = useStudentData();
  const [activePage, setActivePage] = useState(1);
  // Sentences approved since the student last looked: celebrated once
  const fresh = useNewApprovals(user.id, userSentences, loaded === "ready");
  // "Delete my account", for a student who signs in with Google
  const heading = useRef<HTMLHeadingElement>(null);
  const leaving = useLeaving(heading);

  if (!signedIn) {
    return (
      <div className="paper-mine">
        <h1 className="visually-hidden">My sentences</h1>
        <SignInPrompt>Sign in to write your own sentences and see them here.</SignInPrompt>
      </div>
    );
  }

  if (loaded === "loading") return <PageLoading />;
  if (loaded === "failed") {
    return (
      <div className="paper-mine">
        <h1 ref={heading} tabIndex={-1} className="visually-hidden">My sentences</h1>
        <LeavingNote leaving={leaving} />
        <div className="page-message" role="alert">
          <p>
            We couldn&apos;t load your sentences. Check your internet
            connection, then try again.
          </p>
          <button type="button" className="paper-btn paper-btn--action" onClick={retry}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  // Everything below is worked out from the store each time this draws, so
  // it can never be out of date.
  const itemsPerPage = config.SentencesPerPageForMyPage;
  const pageCount = Math.ceil(userSentences.length / itemsPerPage);
  // If the list shrinks, don't stay on a page that no longer exists
  const page = Math.min(activePage, Math.max(pageCount, 1));
  // Newest first, then the slice for the open page
  const pageItems = [...userSentences]
    .reverse()
    .slice((page - 1) * itemsPerPage, page * itemsPerPage);
  // There is a Tell sentence the student hasn't written for yet
  const more = nextDay(userSentences, tellSentences.length) !== undefined;

  return (
    <div className="paper-mine">
      <div className="paper-mine__top">
        <h1>My sentences</h1>
        {more && (
          <Link to="/Write" className="paper-btn paper-btn--action">
            Write your next sentence
          </Link>
        )}
      </div>

      <LeavingNote leaving={leaving} />

      {fresh.size > 0 && <JoinedLine count={fresh.size} />}

      {userSentences.length === 0 ? (
        <p className="page-message">
          You haven&apos;t written a sentence yet. Your first Tell is waiting!
        </p>
      ) : (
        <ol className="paper-mine__list">
          {pageItems.map((sentence) => {
            const { note, label } = standing(sentence);
            // No number for an older sentence whose title isn't a day: its
            // place in the list could be another sentence's day
            const day = dayOf(sentence.title);
            const name = day ? `sentence ${day}` : `sentence “${sentence.show}”`;
            return (
              <li key={sentence._id} className={fresh.has(sentence._id) ? `${note} paper-note--fresh` : note}>
                <div className="paper-mine__head">
                  <span className="paper-note__status">{label}</span>
                  <span className="paper-mine__day">{day ? `Sentence ${day}` : "Sentence"}</span>
                </div>
                {fresh.has(sentence._id) && <JoinedStamp />}
                <p className="paper-mine__show">{sentence.show}</p>
                {/* The tip from the teacher's decision, in Scribbles' words:
                    how to fix it, or praise once it's in the gallery */}
                {sentence.tip && (sentence.toRedo || sentence.approved) && (
                  <div className="paper-mine__tip">
                    <Scribbles
                      mood={sentence.approved ? "happy" : "thinking"}
                      prop={sentence.approved ? "check" : "note"}
                      reaction={fresh.has(sentence._id) ? "cheer" : undefined}
                      size={56}
                      decorative
                    />
                    <p
                      className={
                        sentence.approved
                          ? "paper-mine__tip-bubble paper-mine__tip-bubble--praise"
                          : "paper-mine__tip-bubble"
                      }
                    >
                      <span className="paper-mine__tip-label">
                        {sentence.approved ? "Scribbles says" : "Scribbles\u2019 tip"}
                      </span>
                      {sentence.tip.text}
                    </p>
                  </div>
                )}
                <div className="paper-mine__foot">
                  <p className="paper-mine__tell">{withoutAsk(sentence.tell)}</p>
                  <div className="paper-mine__actions">
                    {/* Once it's in the gallery, its picture's frame */}
                    {sentence.approved && (
                      <Link
                        to={`/Frame/${sentence._id}`}
                        className="paper-mine__edit"
                        aria-label={`Pick a frame: ${name}`}
                      >
                        Pick a frame
                      </Link>
                    )}
                    <Link
                      to={`/Write/${sentence._id}`}
                      className="paper-mine__edit"
                      aria-label={`${sentence.toRedo ? "Try again" : "Edit"}: ${name}`}
                    >
                      {sentence.toRedo ? "Try again" : "Edit"}
                    </Link>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {pageCount > 1 && (
        <nav className="paper-mine__pages" aria-label="Pages">
          {Array.from({ length: pageCount }, (_, i) => i + 1).map((number) => (
            <button
              type="button"
              key={number}
              aria-current={number === page ? "page" : undefined}
              aria-label={`Page ${number}`}
              onClick={() => setActivePage(number)}
            >
              {number}
            </button>
          ))}
        </nav>
      )}

      <LeavingFoot leaving={leaving} />
    </div>
  );
}
export default MyPage;
