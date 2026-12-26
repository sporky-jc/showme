import { useEffect, useRef, useState, type RefObject } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import * as api from "../api";
import { forgetOthersTabDrafts } from "../drafts";
import { isStudent } from "../gate";
import type { User } from "../api/types";
import type { AppDispatch, RootState } from "../reducers/types";

// "Delete my account" for a student who signs in with Google
// (backend/controllers/deleteStudent.ts). A press sets a date 7 days on;
// until the server takes the account up, "Keep my account" calls it off.
// The server says who may (`canDelete`) and the date (`deleteAt`).

// The same as LONGEST_DELETE_WAIT_DAYS in backend/contract/api.ts (the site
// takes only types from there); a test holds the two together
export const LONGEST_WAIT_DAYS = 30;

const FAILED = "That didn't work. Check your internet connection, then press the button again.";

// "Friday, January 1"
export const dayOf = (at: Date) =>
  at.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });

// What both parts below share, for the page they are on
// (components/Leaving.tsx). `heading`: where
// the keyboard goes when "Keep" leaves no button to go to.
export const useLeaving = (heading: RefObject<HTMLElement | null>) => {
  const { id, canDelete, deleteAt } = useSelector((state: RootState) => state.user);
  const dispatch = useDispatch<AppDispatch>();
  const store = useStore<RootState>();
  const [busy, setBusy] = useState(false);
  // What the last press led to, and whose press it was: the next student to
  // sign in on this page isn't told about it
  const [last, setLast] = useState<{ id?: string; said?: string; failed?: string }>({});
  const { said = "", failed = "" } = last.id === id ? last : {};
  const note = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLElement>(null);

  // Each press takes its own button away: the keyboard goes to the one that
  // came in its place
  const pressed = useRef(false);
  useEffect(() => {
    if (!pressed.current) return;
    pressed.current = false;
    const next = (deleteAt ? note : foot).current?.querySelector("button") ?? heading.current;
    next?.focus();
    // The note's words too, not only its button
    if (deleteAt) note.current?.scrollIntoView?.({ block: "center" });
  }, [deleteAt, heading]);

  const press = async (send: (student: string) => Promise<{ data: User }>) => {
    if (busy) return;
    setBusy(true);
    setLast({});
    // Signed out, or somebody else, while an answer was on its way
    const gone = () => store.getState().user.id !== id;
    try {
      // Another tab may have signed someone else in since: a press is never
      // about their account. (The press says whose it is too, and the server
      // refuses it if someone signs in right after this.)
      const { loginAge: _age, ...now } = (await api.fetchUser()).data;
      if (!gone() && now.id !== id) {
        dispatch({ type: "FIND_USER", payload: now });
        // (as in fetchUser, actions/user.ts)
        if (!isStudent(now)) forgetOthersTabDrafts(now.id);
      } else if (!gone()) {
        const { data } = await send(String(id ?? ""));
        if (typeof data?.id !== "string") throw new Error("Unexpected answer");
        if (!gone()) {
          pressed.current = true;
          dispatch({ type: "FIND_USER", payload: data });
          setLast({ id, said: data.deleteAt ? `Your account will be deleted on ${dayOf(new Date(data.deleteAt))}.` : "Your account will not be deleted." });
        }
      }
    } catch (error) {
      // The server's own words when it says no
      const response = (error as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
      // (401: the login ended, and the page asks to sign in again)
      if (response?.status !== 401) {
        const ownWords = response?.status === 403 && typeof response.data?.message === "string";
        setLast({ id, failed: ownWords ? (response.data!.message as string) : FAILED });
      }
    }
    setBusy(false);
  };

  return {
    canDelete,
    deleteAt,
    busy,
    failed,
    said,
    note,
    foot,
    forget: () => setLast({}),
    keep: () => press(api.keepStudentAccount),
    remove: () => press(api.deleteStudentAccount),
  };
};
export type Leaving = ReturnType<typeof useLeaving>;
