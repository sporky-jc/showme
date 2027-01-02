import React from "react";
import { useSelector } from "react-redux";
import Today from "./Today";
import Welcome from "./Welcome";
import { WaitForFeatures } from "../components/NoFeatures";
import { useFeature } from "../features";
import { useIsParent, useMaybeParent } from "../grownUp";
import type { RootState } from "../reducers/types";

// The first page: Welcome for a visitor, Today for a signed-in student. A
// grown-up who signed up for their kids doesn't write, so they get Welcome
// too, with a way to My kids where it asks a visitor to sign in.
function Home() {
  const user = useSelector((state: RootState) => state.user);
  const signedIn = Object.keys(user).length !== 0;
  const parent = useIsParent();
  const slips = useFeature("classCodes");
  const maybeParent = useMaybeParent();
  if (maybeParent && !parent) return <WaitForFeatures />;
  return <div className="contenthome">{signedIn && !parent ? <Today /> : <Welcome parent={parent} slips={slips} />}</div>;
}

export default Home;
