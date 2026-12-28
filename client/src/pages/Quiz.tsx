import React, { useEffect, useRef, useState, type MouseEvent } from "react";
import { Link } from "react-router";
import { useSelector } from "react-redux";
import PageLoading from "../components/PageLoading";
import SetPicker from "../components/SetPicker";
import SetsFailed from "../components/SetsFailed";
import SignInPrompt from "../components/SignInPrompt";
import { useStudentData } from "../components/useStudentData";
import type { RootState } from "../reducers/types";
import Scribbles from "../scribbles";
import { SETS, SET_ORDER, tellsIn } from "../sets";
import { QUESTIONS, suggestSet } from "../startQuiz";
import { nextTell } from "../tells";

// A double tap on an answer must not answer the next question too: its buttons
// come up under the same finger. Presses this soon after a new one are ignored.
const SETTLE_MS = 400;

// The starting quiz: a few questions, then a set to try first. No timer, no
// score, and nothing about right or wrong. The answers stay in this page's
// memory: they are never saved or sent, only the set the student then picks.
function Quiz() {
  const user = useSelector((state: RootState) => state.user);
  const tellSentences = useSelector((state: RootState) => state.tellsentences);
  const userSentences = useSelector((state: RootState) => state.usersentences);
  const { loaded, retry } = useStudentData({ forNext: true });
  const [right, setRight] = useState<readonly boolean[]>([]);
  // The keyboard, and a screen reader, go to each new question and the result:
  // the button they pressed is gone
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (right.length > 0) heading.current?.focus();
  }, [right]);
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, [right, loaded]);
  const notTooSoon = (event: MouseEvent) => {
    if (Date.now() - shownAt.current >= SETTLE_MS) return;
    event.preventDefault();
    event.stopPropagation();
  };

  if (Object.keys(user).length === 0) return <SignInPrompt>Sign in to take the quiz.</SignInPrompt>;
  if (loaded === "loading") return <PageLoading />;
  if (loaded === "failed") return <SetsFailed retry={retry} />;

  const found = suggestSet(right);
  if (found) {
    // Someone who has written it all already gets the next set with a Tell left
    const from = SET_ORDER.indexOf(found);
    const left = [...SET_ORDER.slice(from), ...SET_ORDER.slice(0, from)].find((set) =>
      nextTell(userSentences, tellsIn(tellSentences, set))
    );
    const suggested = left ?? found;
    return (
      <div className="paper-sets" onClickCapture={notTooSoon}>
        <div className="paper-quiz__top">
          <div>
            <h1 ref={heading} tabIndex={-1}>
              Try {SETS[suggested].name} first
            </h1>
            <p className="paper-sets__lead">
              You will practice: {SETS[suggested].about.replace(/^\w/, (letter) => letter.toLowerCase())} Here is a sentence from each set. Which one would you like to
              write?
            </p>
          </div>
          <Scribbles mood="happy" size={100} decorative />
        </div>
        <SetPicker suggested={suggested} />
        <p className="paper-sets__back">
          <Link to="/" className="paper-btn">
            Back to home
          </Link>
        </p>
      </div>
    );
  }

  const question = QUESTIONS[right.length];
  const answer = (choice?: number) => setRight([...right, choice === question.answer]);
  return (
    <div className="paper-quiz" onClickCapture={notTooSoon}>
      <div className="paper-card paper-quiz__card">
        {/* (Not "1 of 6": it often stops after three) */}
        <p className="paper-status paper-status--turn" id="quiz-part">{right.length < 3 ? "A few quick questions" : "Just three more"}</p>
        <h1 ref={heading} tabIndex={-1} id="quiz-question" aria-describedby={question.line ? "quiz-part quiz-line" : "quiz-part"}>
          {question.q}
        </h1>
        {question.line && <p className="paper-quiz__line" id="quiz-line">{question.line}</p>}
        <div className="paper-quiz__choices" role="group" aria-labelledby="quiz-question" key={right.length}>
          {question.choices.map((words, choice) => (
            <button key={words} type="button" className="paper-btn paper-quiz__choice" onClick={() => answer(choice)}>
              {words}
            </button>
          ))}
          <button type="button" className="paper-btn paper-quiz__choice paper-quiz__choice--unsure" onClick={() => answer()}>
            I&apos;m not sure
          </button>
        </div>
      </div>
      <p className="paper-sets__back">
        <Link to="/Sets" className="paper-btn">
          Pick for myself
        </Link>
      </p>
    </div>
  );
}

export default Quiz;
