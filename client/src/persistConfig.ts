import storage from "redux-persist/es/storage";
import { createTransform } from "redux-persist";
import type { PersistConfig, PersistedState } from "redux-persist";
import type { TellSentence } from "./api/types";
import type { RootState } from "./reducers/types";
import type { UserState } from "./reducers/user";

// Never saved in the browser between visits:
// - `session`, whether the server has confirmed who is logged in, and
//   `features`, which features being tried out are on. Both must start over
//   on every visit, or pages would trust a remembered user, or show a
//   feature that has since been turned off.
// - `approvalsentences`, the Teacher page's queue (students' full names,
//   writing nobody has approved, Scribbles' "Check in" notes), and
//   `usersentences`, a student's own list. On a shared school computer the
//   next person could read a saved copy, and nothing is lost by not keeping
//   one: both pages ask the server again before they draw (pages/Admin.tsx,
//   components/useStudentData.ts).
const NEVER_SAVED: (keyof RootState)[] = ["session", "features", "signUpCheckKey", "approvalsentences", "usersentences"];

// Browsers that used the site before a part joined that list still hold a
// copy of it: left out when the saved state is read back, and gone from the
// browser the next time the state is saved (the app saves as it starts).
// Raise `version` whenever NEVER_SAVED grows.
const dropNeverSaved = async (state: PersistedState): Promise<PersistedState> => {
  if (!state) return state;
  const kept: Record<string, unknown> = { ...state };
  for (const part of NEVER_SAVED) delete kept[part];
  return kept as PersistedState;
};

// Who was signed in, as saved: most kids close the tab instead of logging
// out, so the next person on that computer finds only what the Gallery shows
// anyone ("Mia T."): the last name cut to its first letter, the way the
// Gallery cuts it (initialOf in backend/contract/api.ts), and no email. The
// page itself keeps the whole name, from the server's answer. Each visit
// saves every part again as it starts, so an older whole copy goes then.
// (tasks/claude-shared-name-plan.md)
const initialOf = (name: string) => Array.from(name.trim())[0];
const slimUser = createTransform<UserState, UserState>(
  (user) => {
    // (Nor whether their account is about to be deleted: the server says so
    // on every visit. Nor the set they start at: someone may have changed it
    // on another device, and the wrong one would show the wrong Tell.)
    const { email: _email, deleteAt: _at, canDelete: _can, startSet: _set, lastName, ...kept } = user;
    // A copy saved by an older version may hold null
    const initial = typeof lastName === "string" ? initialOf(lastName) : undefined;
    return initial === undefined ? kept : { ...kept, lastName: initial };
  },
  (user) => user,
  { whitelist: ["user"] }
);

// A Tell list saved before Tells had sets is not read back: with it, a student
// who starts at Leap would be shown a Starter Tell. The fresh one is asked for
// on every visit, and the pages wait for it.
const tellsWithSets = createTransform<TellSentence[], TellSentence[]>(
  (tells) => tells,
  (tells) => (Array.isArray(tells) && tells.some((tell) => tell?.level) ? tells : []),
  { whitelist: ["tellsentences"] }
);

// What redux-persist saves in the browser between visits: everything else
// (the public Tell list and gallery, and who was signed in, slimmed).
const persistConfig: PersistConfig<RootState> = {
  key: "root",
  version: 3,
  storage,
  blacklist: NEVER_SAVED,
  migrate: dropNeverSaved,
  transforms: [slimUser, tellsWithSets],
};

export default persistConfig;
