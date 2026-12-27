// Whether the server said this device knows a kid: yes or nothing, never who.
// The device cookie can't be read by the page, so without this mark the home
// page would ask the server for names on every visit, everybody's included.
// It only decides whether to ask. The server decides what is shown, and an
// answer with no kids takes the mark off (fetchDeviceKids in api/index.ts).
const KNOWS_A_KID = "showme.knowsAKid";

// How many times the mark was set on this page: an older answer with no kids
// that comes later doesn't take off a newer mark
let timesSet = 0;
export const timesMarked = () => timesSet;

export const markDevice = (knowsAKid: boolean) => {
  if (knowsAKid) timesSet += 1;
  try {
    if (knowsAKid) window.localStorage.setItem(KNOWS_A_KID, "yes");
    else window.localStorage.removeItem(KNOWS_A_KID);
  } catch {
    // A browser that keeps nothing: the names are still in the pop-up
  }
};

export const deviceKnowsAKid = () => {
  try {
    return window.localStorage.getItem(KNOWS_A_KID) !== null;
  } catch {
    return false;
  }
};
