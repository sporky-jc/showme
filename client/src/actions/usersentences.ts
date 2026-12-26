import * as api from "../api";
import { isAxiosError } from "axios";
import { kidSaveProblemOf, signInNeeded } from "../api/interceptors";
import type { SignInWhy } from "../api/interceptors";
import type { EditSentenceBody, Frame, NewSentenceBody, OwnSentence, SaveRefused } from "../api/types";
import type { AppThunk, RootState } from "../reducers/types";
import { fetchUser } from "./user";

// Whether the student signed in now is still there when an answer comes. If
// they left, it stays out of the list on the screen: that is the next
// student's.
const stillHere = (getState: () => RootState) => {
  const { id } = getState().user;
  return () => getState().user.id === id;
};

// The server refused a page's request because someone else is signed in now
const notTheirs = (error: unknown) =>
  isAxiosError<Partial<SaveRefused>>(error) && error.response?.data?.wrongWriter === true;

// Retrieve user sentences. Answers whether they arrived, for pages that
// can't show the right thing without them (Today). If someone else has
// signed in on this page while they were on their way, they're dropped.
// If someone else has signed in in another tab, the server sends nothing: the
// page asks who that is and becomes theirs (a student is asked "Are you ...?"
// first, however new their login is: they didn't sign in on this page).
export const getUserSentences = (): AppThunk<Promise<boolean>> => async (dispatch, getState) => {
  const student = String(getState().user.id ?? "");
  try {
    const { data } = await api.fetchOwnSentencesAtStart(student);
    if (String(getState().user.id ?? "") !== student) return false;

    dispatch({ type: "FETCH_ALL", payload: data });
    return true;
  } catch (error) {
    console.log((error as Error).message);
    if (notTheirs(error) && String(getState().user.id ?? "") === student) await dispatch(fetchUser());
    return false;
  }
};

// What happened to a sentence sent to the server (POST or PATCH /MyPage), so
// the Write page can say the right thing (and keep the student's words if it
// wasn't saved):
// - saved: the sentence as the server saved it
// - already-sent: there's already a sentence for that day (409), most often
//   this same one, saved by an earlier press whose answer got lost. With
//   it, the student's sentence for that day, once their list is reloaded.
// - too-many: the server's rate limit (429), with its message
// - missing: the sentence isn't there anymore (404)
// - refused: the server turned the sentence down (any other 4xx)
// - words-needed: a kid's hour ran out (or someone else signed in here)
//   and the site couldn't start a new session by itself: the kid types their
//   secret words (`known`: this device knows them). See api/interceptors.ts.
// - ended: the kid's login was ended on purpose; their grown-up gets them
//   back in
// - sign-in-needed: a Google student's hour ran out, or someone else is
//   signed in here now (`why`): they sign in again before their sentence can
//   be sent
// - unreachable: no answer, or the server broke (5xx): worth trying again
export type SaveResult =
  | { kind: "saved"; sentence: OwnSentence }
  | { kind: "already-sent"; sentence?: OwnSentence }
  | { kind: "too-many"; message?: string }
  | { kind: "missing" }
  | { kind: "refused" }
  | { kind: "words-needed"; known: boolean }
  | { kind: "ended" }
  | { kind: "sign-in-needed"; why: SignInWhy }
  | { kind: "unreachable" };

const isKid = (getState: () => RootState) => getState().user.role === "kid";

const failureOf = (error: unknown): SaveResult => {
  console.log((error as Error).message);
  const kidSave = kidSaveProblemOf(error);
  if (kidSave) return kidSave.kind === "ended" ? { kind: "ended" } : { kind: "words-needed", known: kidSave.known };
  const why = signInNeeded(error);
  if (why) return { kind: "sign-in-needed", why };
  if (!isAxiosError<{ message?: unknown }>(error) || !error.response) {
    return { kind: "unreachable" };
  }
  const { status, data } = error.response;
  if (status === 409) return { kind: "already-sent" };
  if (status === 429) {
    const message = typeof data?.message === "string" ? data.message : undefined;
    return { kind: "too-many", message };
  }
  if (status === 404) return { kind: "missing" };
  if (status >= 400 && status < 500) return { kind: "refused" };
  return { kind: "unreachable" };
};

// Update an edited sentence
export const editSentences =
  (editedSentence: EditSentenceBody): AppThunk<Promise<SaveResult>> =>
  async (dispatch, getState) => {
    const here = stillHere(getState);
    try {
      const { data } = await api.editUserSentences(editedSentence, isKid(getState));
      if (here()) dispatch({ type: "EDIT", payload: data });
      return { kind: "saved", sentence: data };
    } catch (error) {
      return failureOf(error);
    }
  };

// Pick the frame an approved sentence has in the gallery
export const pickFrame =
  (id: string, frame: Frame): AppThunk<Promise<SaveResult>> =>
  async (dispatch, getState) => {
    const here = stillHere(getState);
    try {
      const { data } = await api.setSentenceLook(id, { frame });
      if (here()) dispatch({ type: "EDIT", payload: data });
      return { kind: "saved", sentence: data };
    } catch (error) {
      return failureOf(error);
    }
  };

// Create a new sentence. If the day already has one (409), the student's
// list is reloaded, so the page shows what the server has, and the answer
// carries their sentence for that day.
export const createSentence =
  (newSentence: NewSentenceBody): AppThunk<Promise<SaveResult>> =>
  async (dispatch, getState) => {
    const here = stillHere(getState);
    try {
      const { data } = await api.createSentence(newSentence, isKid(getState));

      if (here()) dispatch({ type: "CREATE", payload: data });
      return { kind: "saved", sentence: data };
    } catch (error) {
      const failure = failureOf(error);
      if (failure.kind !== "already-sent" || !here()) return failure;
      try {
        // (Refused if someone else has signed in by now: the page stays this
        // student's, with their words)
        const { data } = await api.fetchUserSentences(String(getState().user.id ?? ""), isKid(getState));
        if (!here()) return failure;
        dispatch({ type: "FETCH_ALL", payload: data });
        const sentence = data.find(({ title }) => title === newSentence.title);
        return { kind: "already-sent", sentence };
      } catch (listError) {
        // The hour ran out, or someone else signed in, between the two (a
        // kid's page finds out, and gets them back in, on the next press)
        const why = signInNeeded(listError);
        return why ? { kind: "sign-in-needed", why } : failure;
      }
    }
  };

export const clearAllSentences = (): AppThunk => async (dispatch) => {
  dispatch({ type: "CLEAR_ALL" });
};
