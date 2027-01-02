import * as api from "../api";
import type { AppThunk } from "../reducers/types";

// Ask the backend which features being tried out are on. A family's home and
// ways in depend on the answer, so one bad moment isn't the end of it: it's
// asked twice more, after these waits. If it still can't be asked (offline,
// or a backend from before flags), they all stay off.
export const getFeatures = (waits = [1000, 3000]): AppThunk => async (dispatch) => {
  for (const wait of [0, ...waits]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    try {
      const { data } = await api.fetchFeatures();
      dispatch({ type: "FETCH_FEATURES", payload: data });
      break;
    } catch (error) {
      console.log((error as Error).message);
    }
  }
  // Answered or not, the asking is over: an address no page has can now go
  // home (see NavbarComp.tsx)
  dispatch({ type: "FEATURES_ANSWERED" });
};
