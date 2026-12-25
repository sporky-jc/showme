import { useEffect, useRef, useState, type RefObject } from "react";
import { useDispatch, useSelector } from "react-redux";
import * as api from "../api";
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
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const [said, setSaid] = useState("");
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

  const press = async (ask: () => Promise<{ data: User } | undefined>) => {
    if (busy) return;
    setBusy(true);
    setFailed("");
    try {
      const data = (await ask())?.data;
      if (data) {
        if (typeof data.id !== "string") throw new Error("Unexpected answer");
        pressed.current = true;
        dispatch({ type: "FIND_USER", payload: data });
        setSaid(data.deleteAt ? `Your account will be deleted on ${dayOf(new Date(data.deleteAt))}.` : "Your account will not be deleted.");
      }
    } catch (error) {
      // The server's own words when it says no
      const response = (error as { response?: { status?: number; data?: { message?: unknown } } } | null)?.response;
      // (401: the login ended, and the page asks to sign in again)
      if (response?.status !== 401) setFailed(response?.status === 403 && typeof response.data?.message === "string" ? response.data.message : FAILED);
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
    forget: () => setFailed(""),
    keep: () => press(api.keepStudentAccount),
    remove: () =>
      press(async () => {
        // Another tab may have signed someone else in since: never theirs
        const { loginAge: _age, ...now } = (await api.fetchUser()).data;
        if (now.id === id) return api.deleteStudentAccount();
        dispatch({ type: "FIND_USER", payload: now });
      }),
  };
};
export type Leaving = ReturnType<typeof useLeaving>;
