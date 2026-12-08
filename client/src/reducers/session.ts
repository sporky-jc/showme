import type { AppAction } from "./types";

// What the app has asked the server since the page opened.
// `checked`: who is logged in. Until it has, `user` is only who this browser
// remembered from last time, which may be someone else (for example a
// student who used it earlier).
// `featuresAnswered`: which features are on (or that it couldn't be asked).
// Until then a page only a feature adds can't be told from an address no
// page has (see NavbarComp.tsx).
// Never saved in the browser (see persistConfig.ts): every visit asks again.
type Session = { checked: boolean; featuresAnswered: boolean };

const session = (state: Session = { checked: false, featuresAnswered: false }, action: AppAction): Session => {
  switch (action.type) {
    case "SESSION_CHECKED":
      return { ...state, checked: true };
    case "FEATURES_ANSWERED":
      return { ...state, featuresAnswered: true };
    default:
      return state;
  }
};

export default session;
