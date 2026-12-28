import React from "react";
import { Link } from "react-router";
import { useSelector } from "react-redux";
import PageLoading from "../components/PageLoading";
import SetPicker from "../components/SetPicker";
import SetsFailed from "../components/SetsFailed";
import SignInPrompt from "../components/SignInPrompt";
import { useStudentData } from "../components/useStudentData";
import type { RootState } from "../reducers/types";

// Pick your set: where on the road of Tells a student starts (sets.ts).
// Nothing they wrote changes, and they can come back and change it again.
function Sets() {
  const user = useSelector((state: RootState) => state.user);
  const { loaded, retry } = useStudentData({ forNext: true });

  if (Object.keys(user).length === 0) return <SignInPrompt>Sign in to pick your set.</SignInPrompt>;
  if (loaded === "loading") return <PageLoading />;
  if (loaded === "failed") return <SetsFailed retry={retry} />;

  return (
    <div className="paper-sets">
      <div>
        <h1>Pick your set</h1>
        <p className="paper-sets__lead">
          You can change this any time. Everything you wrote stays yours, and a half-written sentence waits for you
          until its Tell comes back.
        </p>
      </div>
      <SetPicker />
      <p className="paper-sets__back">
        <Link to="/Quiz" className="paper-btn">
          {user.startSet ? "Take the quiz again" : "Take the quiz"}
        </Link>
        <Link to="/" className="paper-btn">
          Back to home
        </Link>
      </p>
    </div>
  );
}

export default Sets;
