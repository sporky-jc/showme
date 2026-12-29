import type { AxiosError } from "axios";
import * as api from "../api";
import type { Technique, TellSet } from "../api/types";
import type { AppThunk } from "../reducers/types";
import { forgetOthersTabDrafts, forgetTabDrafts } from "../drafts";
import { isStudent, letIn, reloadedBy, YOUNG_LOGIN } from "../gate";

// Retrieve user info. After a sign-in in this tab (`signedInHere`), or as the
// page starts, a login the server says is brand new was just made by the
// person at the screen: the page lets them in without asking "Are you ...?"
// (gate.ts). Never from a check in the background (after a save, or when a
// kept page comes back): another tab may have just signed someone in. How old it is goes no further: never into the
// store, so never saved. An answer to a request sent before the page asked
// again (back from the back/forward cache) is ignored. So is one that comes
// when the person on the screen is no longer who it was: they logged out
// meanwhile, and it would bring them back. Only right after a sign-in is the
// person meant to change (`opening`: this is the page starting, not that).
// Answers how it went, for a sign-in to say so: "nobody" is signed in,
// "failed" (no answer, or a server fault), or "done" (an ignored answer too).
export const fetchUser =
  (signedInHere = false, opening = false): AppThunk<Promise<"done" | "nobody" | "failed">> =>
  async (dispatch, getState) => {
  const round = getState().session.round;
  const { id } = getState().user;
  try {
    const { data } = await api.fetchUser();
    if (getState().session.round !== round) return "done";
    if ((!signedInHere || opening) && getState().user.id !== id) return "done";
    const { loginAge, ...user } = data;
    dispatch({ type: "FIND_USER", payload: user });
    // A teacher or a grown-up is never asked "Are you ...?", so this is when
    // they are let in: a student's unsent words go. (Not for another student:
    // theirs go once that one says who they are, in `letIn`.)
    if (!isStudent(user)) forgetOthersTabDrafts(user.id);
    if (signedInHere && typeof loginAge === "number" && loginAge >= 0 && loginAge < YOUNG_LOGIN) {
      letIn(user.id);
      dispatch({ type: "LET_IN", payload: user.id });
      if (!opening && user.role === "kid") dispatch({ type: "JUST_IN", payload: user.id });
    }
    return "done";
  } catch (error) {
    // 401 just means "nobody is logged in", which is normal for visitors
    const { response, message } = error as AxiosError;
    if (response?.status === 401) return "nobody";
    console.error(message);
    return "failed";
  }
};

// When the app opens, ask the server who is logged in. The httpOnly login
// cookie is the proof; what redux-persist restored from the browser's storage
// is only a memory of a login. So:
//   - valid cookie: show that user (even if nothing was remembered, e.g. the
//     storage was cleared, or a test robot logged in through the test door)
//   - no or expired cookie (401): the interceptor logs out
//   - no answer (offline): leave things as they are
// Whatever the answer, mark the check done: pages that depend on who is logged
// in (Admin) wait for it instead of judging by what was remembered.
// A reload of a page this student was let in on, a moment ago, shows their
// page while the check runs (gate.ts); any other student's page waits for it.
export const checkSession = (): AppThunk => async (dispatch, getState) => {
  const { id } = getState().user;
  if (id && reloadedBy(id)) dispatch({ type: "LET_IN", payload: id });
  let went: "done" | "nobody" | "failed" = "failed";
  try {
    went = await dispatch(fetchUser(true, true));
  } finally {
    dispatch({ type: "SESSION_CHECKED", payload: went });
  }
};

// The student picks the set they start at. Answers "saved", or what to tell
// them: their page changes only once it is saved, so it never shows a Tell the
// server didn't hear of.
export type SetSaved = "saved" | { problem: string; again: boolean };
const NOT_SAVED: SetSaved = { problem: "We couldn't save your set. Check your internet connection, then try again.", again: true };
export const chooseSet =
  (set: TellSet): AppThunk<Promise<SetSaved>> =>
  async (dispatch, getState) => {
    const { id } = getState().user;
    if (id === undefined) return NOT_SAVED;
    try {
      const { data } = await api.chooseSet({ set, from: id });
      // (They logged out meanwhile, or someone else is here now: not theirs)
      if (getState().user.id !== id || data.id !== id) return NOT_SAVED;
      dispatch({ type: "FIND_USER", payload: data });
      return "saved";
    } catch (error) {
      // Someone else has signed in, in another tab: ask who that is, so the
      // page asks "Are you ...?" (gate.ts)
      const { response } = error as AxiosError<{ wrongWriter?: boolean; paused?: boolean; message?: string }>;
      if (response?.data?.wrongWriter === true) await dispatch(fetchUser());
      // The server's own words: their family is paused, or too many tries
      const { paused, message } = response?.data ?? {};
      if (message && (paused === true || response?.status === 429)) return { problem: message, again: !paused };
      return NOT_SAVED;
    }
  };

// The student has seen a refresher: noted on screen at once, then on the
// server (their profile, so it holds on any device). If the server can't be
// told, it may open by itself once more next time; nothing else is lost. The
// same if it refuses, because someone else has signed in in another tab: the
// student asked for nothing here, so the page says nothing (their next save
// or list asks who is there).
export const markRefresherSeen =
  (technique: Technique): AppThunk =>
  async (dispatch, getState) => {
    const { id } = getState().user;
    dispatch({ type: "SAW_REFRESHER", payload: technique });
    try {
      const { data } = await api.markRefresherSeen(id ?? "", technique);
      // They logged out meanwhile: the answer mustn't bring them back
      if (getState().user.id !== id) return;
      // The student as the server has them now (an older server may answer
      // with nothing: then the screen keeps what it has). Never someone else
      // who signed in in another tab: this page, and its words, aren't theirs
      if (data && data.id === id) dispatch({ type: "FIND_USER", payload: data });
    } catch (error) {
      console.log((error as Error).message);
    }
  };

// Logout User. The backend cancels the login and deletes the httpOnly cookie
// (JavaScript can't). Only once it has said so is the user forgotten on
// screen: if it never got the message, the cookie still works, and a screen
// that looked logged out would sign the next person in as this user on the
// next reload. A 401 means the server already counts nobody signed in (the
// session ran out), so the cookie no longer works: that is logged out too.
// Words they typed and didn't send go too, unless they are a kid (drafts.ts).
// Answers whether the user is now logged out.
export const logoutUser = (): AppThunk<Promise<boolean>> => async (dispatch, getState) => {
  // (Read first: a 401 has emptied the user by the time it gets here)
  const { id } = getState().user;
  try {
    await api.logoutUser();
  } catch (error) {
    if ((error as { response?: { status?: number } }).response?.status !== 401) {
      console.error((error as Error).message);
      return false;
    }
  }
  if (id) forgetTabDrafts(id);
  dispatch({ type: "LOGOUT" });
  return true;
};
