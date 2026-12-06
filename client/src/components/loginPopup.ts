import { createContext, useContext } from "react";

// Opens the "Sign in with Google" pop-up from any page. NavbarComp owns the
// pop-up and hands this opener down to the pages it shows; outside it (e.g. a
// page drawn on its own in a test), opening does nothing.
// `start`: "slip" opens it on "I have my slip", a kid's way in. Anything else
// (a click event, say) opens it on its first screen.
export const OpenLoginContext = createContext<(start?: unknown) => void>(() => {});

export const useOpenLogin = () => useContext(OpenLoginContext);
