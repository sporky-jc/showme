import { useCallback, useEffect, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import { getTellSentences } from "../actions/tellsentences";
import { hasIds } from "../tells";
import { fetchUser } from "../actions/user";
import { getUserSentences } from "../actions/usersentences";
import type { AppDispatch, RootState } from "../reducers/types";

// What a signed-in student's pages (Today, Write, My sentences) need before
// they can draw: the student's own sentences, fresh from the server, and the
// Tell sentences (the app asks for those when it opens; ask again if they
// still aren't here). The next Tell is worked out from
// both, so a page that drew without them would show the wrong one.
//
// `forNext`: the page shows their next Tell, so it also needs the set they
// start at.
//
// Nothing is asked for while nobody is signed in. `retry` asks again after a
// failure.
export function useStudentData({ forNext = false } = {}) {
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const user = useSelector((state: RootState) => state.user);
  // Who the data is for. An answer only counts for the student and the
  // request it was for: after a login runs out and someone signs in again on
  // the same page, the page waits for the new list instead of drawing from
  // the emptied one (which would offer the first Tell again).
  // The set they start at decides their next Tell too, and only the server
  // knows it (it isn't in the browser's saved copy, see persistConfig.ts): a
  // page waits for the first check, and "Try again" asks again if it failed.
  const checkFailed = useSelector((state: RootState) => forNext && state.session.checkFailed === true && state.user.startSet === undefined);
  const setKnown = useSelector((state: RootState) => !forNext || state.session.checked || state.user.startSet !== undefined);
  const who = Object.keys(user).length === 0 ? null : String(user.id ?? "signed in");
  const [attempt, setAttempt] = useState(0);
  const asked = who === null ? null : `${who}/${attempt}`;
  const [answer, setAnswer] = useState<{ asked: string; arrived: boolean } | null>(null);

  useEffect(() => {
    if (asked === null) return;
    let current = true;
    (async () => {
      if (store.getState().session.checkFailed) await dispatch(fetchUser());
      const mine = await dispatch(getUserSentences());
      // A list saved before Tells had ids is fetched again (see tells.ts)
      const tells =
        hasIds(store.getState().tellsentences) || (await dispatch(getTellSentences()));
      if (current) setAnswer({ asked, arrived: mine && tells });
    })();
    return () => {
      current = false;
      // Signing out empties the list, so the answer about it goes too: the
      // same student signing back in waits for a new one
      setAnswer(null);
    };
  }, [dispatch, store, asked]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const loaded: "loading" | "ready" | "failed" =
    answer?.asked !== asked || !setKnown ? "loading" : answer.arrived && !checkFailed ? "ready" : "failed";
  return { loaded, retry };
}
