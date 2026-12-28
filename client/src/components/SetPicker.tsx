import React, { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { useDispatch, useSelector } from "react-redux";
import { chooseSet } from "../actions/user";
import { dayPicture } from "../dayPictures";
import type { TellSet } from "../api/types";
import type { AppDispatch, RootState } from "../reducers/types";
import { SETS, SET_ORDER, tellsIn } from "../sets";
import { nextTell, withoutAsk } from "../tells";

// The three sets side by side, each with the Tell the student would get there,
// so they choose by the work itself. Picking one saves it and opens Today.
// `suggested`: the one the starting quiz found (pages/Quiz.tsx).
function SetPicker({ suggested }: { suggested?: TellSet }) {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.user);
  const tellSentences = useSelector((state: RootState) => state.tellsentences);
  const userSentences = useSelector((state: RootState) => state.usersentences);
  const [saving, setSaving] = useState<TellSet | null>(null);
  const [failed, setFailed] = useState<{ set: TellSet; problem: string; again: boolean } | null>(null);
  const problem = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (failed) problem.current?.focus();
  }, [failed]);

  // Where they are: their next Tell's set. A new student who has picked
  // nothing isn't anywhere yet, so they can pick Starter too.
  const here =
    user.startSet || userSentences.length > 0 ? nextTell(userSentences, tellSentences, user.startSet)?.level : undefined;

  // An answer that comes after they have gone to another page doesn't move them
  const onPage = useRef(false);
  useEffect(() => {
    onPage.current = true;
    return () => {
      onPage.current = false;
    };
  }, []);

  const pick = async (set: TellSet) => {
    if (saving) return;
    setSaving(set);
    setFailed(null);
    const answer = await dispatch(chooseSet(set));
    if (!onPage.current) return;
    if (answer === "saved") return navigate("/", { state: { picked: set } });
    setSaving(null);
    setFailed({ set, ...answer });
  };

  // The suggested one first: on a phone the last card is far down
  const order = suggested ? [suggested, ...SET_ORDER.filter((set) => set !== suggested)] : SET_ORDER;
  return (
    <>
      {failed && (
        <div className="page-message" role="alert">
          <p ref={problem} tabIndex={-1}>
            {failed.problem}
          </p>
          {failed.again && (
            <button type="button" className="paper-btn paper-btn--action" onClick={() => pick(failed.set)}>
              Try again
            </button>
          )}
        </div>
      )}
      <ul className="paper-sets__list">
        {order.map((set) => {
          const { name, about } = SETS[set];
          const tells = tellsIn(tellSentences, set);
          // The one they would get, or none: every Tell in it is written
          const first = nextTell(userSentences, tells);
          const sample = first ?? tells[0];
          return (
            <li key={set} className={set === suggested ? "paper-card paper-sets__card paper-sets__card--fits" : "paper-card paper-sets__card"}>
              {sample && <img className="paper-sets__photo" {...dayPicture(sample, "gallery")} alt="" />}
              <h2>{name}</h2>
              <p className="paper-sets__about">{about}</p>
              {sample && <p className="paper-sets__tell">“{withoutAsk(sample.tell)}”</p>}
              {!first ? (
                <p className="paper-status paper-status--done">All done</p>
              ) : here === set ? (
                <p className="paper-status paper-status--turn">You are here</p>
              ) : (
                <button
                  type="button"
                  className={suggested && set !== suggested ? "paper-btn paper-sets__other" : "paper-btn paper-btn--action"}
                  aria-disabled={saving !== null}
                  onClick={() => pick(set)}
                >
                  {saving === set ? "Saving..." : `Start with ${name}`}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}

export default SetPicker;
