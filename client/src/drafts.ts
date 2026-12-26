// What someone has typed on the Write page and not yet saved. It is kept
// until a save succeeds, so it survives a link, Back, a reload, or an hour
// that ran out. One box for each person and sentence; only that person,
// signed in, is shown it.
//
// A kid's words (spec/SPEC-family-sign-up.md) also survive a login that was
// ended on purpose, and "Let someone else write". Where they are kept depends
// on the device:
// - Always in this tab (sessionStorage), which the browser empties when the
//   tab is closed. So nothing a kid typed is left behind on a school or
//   library computer, or beside a notebook that is kept private.
// - Also for good (localStorage), so it survives a closed page, only on a
//   device that knows the kid and whose notebook isn't kept private: their
//   family's own device (`lasting`).
//
// Anyone else's words (a student who signs in with Google, or a teacher) are
// only ever kept in this tab, as they may be on a shared computer. They go
// when they log out in this tab, and when someone else is let in here
// (gate.ts, actions/user.ts). The Privacy page says so.
const KID = "showme.draft:";
const TAB = "showme.tab-draft:";

export const kidDraftKey = (kidId: string, sentence: string) => `${KID}${kidId}:${sentence}`;
export const tabDraftKey = (id: string, sentence: string) => `${TAB}${id}:${sentence}`;

export const readDraft = (key: string | null) => {
  if (!key) return null;
  try {
    return window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

export const keepDraft = (key: string | null, text: string | null, lasting = false) => {
  if (!key) return;
  try {
    if (text === null) {
      window.sessionStorage.removeItem(key);
      window.localStorage.removeItem(key);
      return;
    }
    window.sessionStorage.setItem(key, text);
    if (lasting) window.localStorage.setItem(key, text);
  } catch {
    // A device that keeps nothing: the words are still in the box
  }
};

const forget = (store: "localStorage" | "sessionStorage", which: (key: string) => boolean) => {
  try {
    const box = window[store];
    Object.keys(box)
      .filter(which)
      .forEach((key) => box.removeItem(key));
  } catch {
    // A device that keeps nothing has nothing to forget
  }
};

// The device forgets this kid ("Forget me")
export const forgetKidDrafts = (kidId: string) => {
  const theirs = (key: string) => key.startsWith(kidDraftKey(kidId, ""));
  forget("localStorage", theirs);
  forget("sessionStorage", theirs);
};

// This person logged out. (A kid has no such words: theirs stay.)
export const forgetTabDrafts = (id: string) => forget("sessionStorage", (key) => key.startsWith(tabDraftKey(id, "")));

// This person is here now: nobody else's words stay in the tab
export const forgetOthersTabDrafts = (id: string) =>
  forget("sessionStorage", (key) => key.startsWith(TAB) && !key.startsWith(tabDraftKey(id, "")));
