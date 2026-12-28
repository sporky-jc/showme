import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useDispatch, useSelector } from "react-redux";
import { chooseSet } from "../actions/user";
import PageLoading from "../components/PageLoading";
import SignInPrompt from "../components/SignInPrompt";
import { useStudentData } from "../components/useStudentData";
import { dayPicture } from "../dayPictures";
import type { TellSet } from "../api/types";
import type { AppDispatch, RootState } from "../reducers/types";
import { SETS, SET_ORDER, tellsIn } from "../sets";
import { nextTell, withoutAsk } from "../tells";

// Pick your set: where on the road of Tells a student starts (sets.ts). Each
// set shows the Tell they would get there, so they choose by the work itself.
// Nothing they wrote changes, and they can come back and change it again.
function Sets() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const user = useSelector((state: RootState) => state.user);
  const tellSentences = useSelector((state: RootState) => state.tellsentences);
  const userSentences = useSelector((state: RootState) => state.usersentences);
  const { loaded, retry } = useStudentData({ forNext: true });
  const [saving, setSaving] = useState<TellSet | null>(null);
  const [failed, setFailed] = useState<{ set: TellSet; problem: string; again: boolean } | null>(null);
  const problem = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (failed) problem.current?.focus();
  }, [failed]);

  if (Object.keys(user).length === 0) return <SignInPrompt>Sign in to pick your set.</SignInPrompt>;
  if (loaded === "loading") return <PageLoading />;
  if (loaded === "failed") {
    return (
      <div className="page-message" role="alert">
        <p>We couldn&apos;t load the sets. Check your internet connection, then try again.</p>
        <button type="button" className="paper-btn paper-btn--action" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  // Where they are: their next Tell's set. A new student who has picked
  // nothing isn't anywhere yet, so they can pick Starter too.
  const here =
    user.startSet || userSentences.length > 0 ? nextTell(userSentences, tellSentences, user.startSet)?.level : undefined;

  const pick = async (set: TellSet) => {
    if (saving) return;
    setSaving(set);
    setFailed(null);
    const answer = await dispatch(chooseSet(set));
    if (answer === "saved") return navigate("/", { state: { picked: set } });
    setSaving(null);
    setFailed({ set, ...answer });
  };

  return (
    <div className="paper-sets">
      <div>
        <h1>Pick your set</h1>
        <p className="paper-sets__lead">
          Start where it feels right. You can change it any time, and everything you wrote stays. If you left a Tell
          half done, your words wait until it comes back.
        </p>
      </div>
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
        {SET_ORDER.map((set) => {
          const { name, about } = SETS[set];
          const tells = tellsIn(tellSentences, set);
          // The one they would get, or none: every Tell in it is written
          const first = nextTell(userSentences, tells);
          const sample = first ?? tells[0];
          return (
            <li key={set} className="paper-card paper-sets__card">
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
                  className="paper-btn paper-btn--action"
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
      <p className="paper-sets__back">
        <Link to="/" className="paper-btn">
          Back to home
        </Link>
      </p>
    </div>
  );
}

export default Sets;
