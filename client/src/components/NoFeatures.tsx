import { useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { getFeatures } from "../actions/features";
import type { AppDispatch, RootState } from "../reducers/types";
import PageLoading from "./PageLoading";

// The features couldn't be asked (see actions/features.ts), and what this
// page should say depends on them: better nothing than the wrong thing
function NoFeatures({ title }: { title: string }) {
  const dispatch = useDispatch<AppDispatch>();
  const [trying, setTrying] = useState(false);
  const tryAgain = async () => {
    if (trying) return;
    setTrying(true);
    await dispatch(getFeatures([]));
    setTrying(false);
  };
  return (
    <div className="paper-privacy">
      <h1 className="paper-privacy__title">{title}</h1>
      {!trying && <p role="alert">We couldn&apos;t load this page. Check your internet connection, then try again.</p>}
      <p role="status">{trying && "Loading..."}</p>
      <button type="button" className="paper-btn paper-btn--action" aria-disabled={trying || undefined} onClick={tryAgain}>
        Try again
      </button>
    </div>
  );
}

// A parent's page, while the features aren't known (useMaybeParent)
export const WaitForFeatures = () =>
  useSelector((state: RootState) => state.session.featuresAnswered) ? <NoFeatures title="My kids" /> : <PageLoading />;

export default NoFeatures;
