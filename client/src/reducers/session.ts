import type { AppAction } from "./types";

// What the app has asked the server since the page opened.
// `checked`: who is logged in. Until it has, `user` is only who this browser
// remembered from last time, which may be someone else (for example a
// student who used it earlier).
// `checkFailed`: it couldn't be asked, so what only the server knows about them
// (the set they start at) is still to come.
// `featuresAnswered`: which features are on (or that it couldn't be asked).
// Until then a page only a feature adds can't be told from an address no
// page has (see NavbarComp.tsx).
// `featuresKnown`: the server really said which are on, for a page whose
// words depend on it (pages/Privacy.tsx).
// `letIn`: the student this page shows, having asked "Are you ...?" or
// seen they only just signed in (gate.ts). Anyone else signed in as a
// student is asked first (components/AreYou.tsx).
// `justIn`: the kid who has just got in by a press or a code on this page,
// until the home page has greeted them (pages/Today.tsx). Never after a reload.
// `round`: goes up each time the page asks again (back from the browser's
// back/forward cache), so an answer to a request sent before then is ignored.
// Never saved in the browser (see persistConfig.ts): every visit asks again.
type Session = { checked: boolean; checkFailed?: boolean; featuresAnswered: boolean; featuresKnown?: boolean; letIn?: string; justIn?: string; round?: number };

const session = (state: Session = { checked: false, featuresAnswered: false }, action: AppAction): Session => {
  switch (action.type) {
    case "SESSION_CHECKED":
      return { ...state, checked: true, checkFailed: action.payload === "failed" };
    case "FIND_USER":
      return state.checkFailed ? { ...state, checkFailed: false } : state;
    case "FETCH_FEATURES":
      // (Not for a page that isn't ours, like a Wi-Fi sign-in page's)
      return typeof action.payload?.classCodes === "boolean" ? { ...state, featuresKnown: true } : state;
    case "FEATURES_ANSWERED":
      return { ...state, featuresAnswered: true };
    case "LET_IN":
      return { ...state, letIn: action.payload };
    case "JUST_IN":
      return { ...state, justIn: action.payload };
    case "ASK_AGAIN":
      return { ...state, letIn: undefined, justIn: undefined, round: (state.round ?? 0) + 1 };
    case "LOGOUT":
      return { ...state, letIn: undefined, justIn: undefined };
    default:
      return state;
  }
};

export default session;
