import { useEffect, useRef } from "react";
import Scribbles from "../scribbles";

// "Are you Mia?": drawn in place of the page for a student who may not be the
// one at the screen (see gate.ts). It names only their first name. Nothing of
// theirs is on the page until they press "I'm Mia". The sign-in pop-up's card
// (paper.css), here in the page itself. The two answers weigh the same: it
// should be no easier to press one than the other.
const AreYou = ({
  firstName,
  failed,
  onYes,
  onNo,
}: {
  firstName: string | undefined;
  // "I'm not ..." couldn't log out (the server couldn't be told)
  failed: boolean;
  onYes: () => void;
  onNo: () => void;
}) => {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  // Pressing "I'm not ..." put the page out of reach while it tried: when it
  // fails, the keyboard goes back to that button, by the message
  const noButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (failed) noButton.current?.focus();
  }, [failed]);
  const name = firstName?.trim() || "you";
  const [yes, no] = firstName?.trim() ? [`I'm ${name}`, `I'm not ${name}`] : ["Yes, it's me", "No, it's not me"];
  return (
    <div className="paper-signin paper-areyou">
      <div className="paper-signin__card">
        <div className="paper-signin__scribbles">
          <Scribbles mood="happy" size={110} decorative />
        </div>
        <h1 id="areyou-title" tabIndex={-1} ref={heading}>
          {firstName?.trim() ? `Are you ${name}?` : "Is this you?"}
        </h1>
        <p id="areyou-why">
          {firstName?.trim()
            ? `If you're not ${name}, tap ${no}. That keeps ${name}'s sentences safe.`
            : `If it's not you, tap ${no}. That keeps your sentences safe.`}
        </p>
        {/* Kept in the page, empty, so a screen reader says the message
            when it comes */}
        <p role="alert" className="paper-areyou__failed">
          {failed ? `That didn't work. Check your internet, then press ${no} again. Or ask a grown-up.` : ""}
        </p>
        <div className="paper-areyou__choices" role="group" aria-labelledby="areyou-title" aria-describedby="areyou-why">
          <button type="button" className="paper-btn" onClick={onYes}>
            {yes}
          </button>
          <button type="button" className="paper-btn" onClick={onNo} ref={noButton}>
            {no}
          </button>
        </div>
      </div>
    </div>
  );
};

export default AreYou;
