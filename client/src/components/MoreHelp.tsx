import type { OwnSentence } from "../api/types";
import { REFRESHERS } from "../refreshers";

// Tips about cleaning up, where a worked example of the skill wouldn't help
const CLEAN_UP = new Set<string>(["readAloud", "capitals", "endMark", "punctuation", "checkWriting"]);

// Under Scribbles' tip, once he has sent a sentence back a few times
// (OwnSentence.moreHelp, tasks/third-miss-plan.md): the skill's own example
// from its lesson, or who can help with the clean-up. Nothing for an allusion:
// its tip already lists the names to pick from, and the lesson's isn't one.
function MoreHelp({ id, tip, technique }: { id: string; tip: OwnSentence["tip"]; technique?: keyof typeof REFRESHERS }) {
  if (tip && CLEAN_UP.has(tip.id)) {
    return (
      <div id={id} className="paper-write__more">
        <p className="paper-write__more-title">Stuck? That’s OK.</p>
        <p>
          {tip.id === "readAloud"
            ? "Read it out loud to someone. Listen for the part that sounds wrong."
            : "Ask someone to look at it with you."}
        </p>
      </div>
    );
  }
  if (!technique || technique === "allusion") return null;
  const { tell, before, phrase, after, clue } = REFRESHERS[technique];
  return (
    <div id={id} className="paper-write__more">
      <p className="paper-write__more-title">See one done</p>
      <div className="paper-refresher__example">
        <p>
          <span className="paper-refresher__tell">Tell</span> {tell}
        </p>
        <p>
          <span className="paper-refresher__show">Show</span> {before}
          <mark>{phrase}</mark>
          {after}
        </p>
      </div>
      <p className="paper-refresher__clue">{clue}</p>
    </div>
  );
}

export default MoreHelp;
