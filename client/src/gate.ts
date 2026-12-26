// "Are you Mia?" (components/AreYou.tsx). A login lasts an hour, so a
// student who closes the tab without logging out is still signed in on that
// computer. Before a student's work shows, the page asks who is there, unless
// the student is plainly still here:
//   - they only just signed in (the server says the login is under a minute
//     old, by its own clock), or
//   - this is a reload of a page they had already said "I'm Mia" on, and the
//     page was left only a moment ago.
// What this keeps in the browser (sessionStorage, so only this tab): whose
// page this tab let in, and when the page was last left. Never who they are
// beyond their id, and never how old the login is.
import { forgetOthersTabDrafts } from "./drafts";
import type { UserState } from "./reducers/user";

const KEY = "showMeLetIn";
// A login younger than this (in seconds) was just made by someone who typed
// or tapped their way in here
export const YOUNG_LOGIN = 60;
// A reload counts only if the page was left this recently (in milliseconds)
const RELOAD_WINDOW = 15000;

type Mark = { id: string; leftAt?: number };

// If the browser won't let the page use sessionStorage, the mark lives in
// memory for this page's life, so "I'm Mia" still works (and never loops)
let inMemory: Mark | null = null;

const read = (): Mark | null => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    return saved && typeof saved.id === "string" ? saved : null;
  } catch {
    return inMemory;
  }
};

const write = (mark: Mark | null) => {
  inMemory = mark;
  try {
    if (mark) sessionStorage.setItem(KEY, JSON.stringify(mark));
    else sessionStorage.removeItem(KEY);
  } catch {
    // storage blocked: the copy in memory is all there is
  }
};

// This tab let this student in ("I'm Mia", or a brand-new login). Words
// someone else typed here and didn't send go (drafts.ts).
export const letIn = (id: string) => {
  forgetOthersTabDrafts(id);
  write({ id });
};

// The question is up, or nobody is signed in: nobody is let in here any more
export const forgetLetIn = () => write(null);

// The page is being left (pagehide): note when, for a reload to check. Only
// if this page let that student in: one still asking (or still loading)
// mustn't let a reload through.
const noteLeaving = (letInId: string | undefined) => {
  const mark = read();
  if (!mark) return;
  write(mark.id === letInId ? { ...mark, leftAt: Date.now() } : null);
};

// Whether this page load is a reload (not a new tab, a typed address, a link,
// Back or Forward, or a tab the browser brought back after it was closed)
const isReload = () => {
  try {
    const [entry] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    return entry?.type === "reload";
  } catch {
    return false;
  }
};

// Whether this page load is a reload by this student, who said "I'm ..." (or
// signed in) in this tab and left it only a moment ago. Either way the time
// it was left is used up, so a later load can't count it again.
export const reloadedBy = (id: string | undefined) => {
  const mark = read();
  if (!mark) return false;
  const away = mark.leftAt === undefined ? NaN : Date.now() - mark.leftAt;
  const reloaded = !!id && mark.id === id && isReload() && away >= 0 && away < RELOAD_WINDOW;
  write(reloaded ? { id: mark.id } : null);
  return reloaded;
};

// Who is asked: anyone signed in who isn't a teacher or a grown-up. (A login
// remembered from before roles were saved has none: asked too.)
export const isStudent = (user: UserState) =>
  typeof user.id === "string" && user.id !== "" && user.isAdmin !== true && user.role !== "grownUp";

// Wires the page up (index.tsx):
//   - when the signed-in student changes or signs out (log out, "Let someone
//     else write", "Forget me", a 401), this tab lets nobody in any more;
//   - leaving the page notes when, for a reload to check;
//   - a page the browser kept and brings back (Back, Forward, or a tab it
//     restores: the back/forward cache) is hidden as it is left, and on its
//     return asks again before anything shows. `recheck` then asks the
//     server who is signed in.
export const askOnReturn = (
  store: {
    getState: () => { user: UserState; session: { letIn?: string } };
    subscribe: (listener: () => void) => () => void;
    dispatch: (action: { type: "ASK_AGAIN" }) => unknown;
  },
  recheck: () => void,
  drawNow: (draw: () => void) => void
) => {
  let was = store.getState().user.id;
  const unsubscribe = store.subscribe(() => {
    const is = store.getState().user.id;
    if (was && is !== was) forgetLetIn();
    was = is;
  });
  const html = document.documentElement;
  const left = (event: PageTransitionEvent) => {
    noteLeaving(store.getState().session.letIn);
    // Hidden before the browser keeps its picture of the page, so the
    // picture it shows on the way back has nothing of the student's (for
    // anyone: it's shown again as soon as the page is back)
    if (event.persisted) html.dataset.gate = "";
  };
  const back = (event: PageTransitionEvent) => {
    if (event.persisted) {
      drawNow(() => store.dispatch({ type: "ASK_AGAIN" }));
      recheck();
    }
    delete html.dataset.gate;
  };
  window.addEventListener("pagehide", left);
  window.addEventListener("pageshow", back);
  // (for tests: undoes all of it)
  return () => {
    unsubscribe();
    window.removeEventListener("pagehide", left);
    window.removeEventListener("pageshow", back);
  };
};
