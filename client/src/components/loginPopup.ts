import { createContext, useContext } from "react";
import type { FamilyKid } from "../api/types";

// Opens the "Sign in with Google" pop-up from any page. NavbarComp owns the
// pop-up and hands this opener down to the pages it shows; outside it (e.g. a
// page drawn on its own in a test), opening does nothing.
// `start`: "code" opens it on the one box for a code (/start). "slip" opens it on a kid's first step: that same box, or
// "Who's writing?" on a device that knows kids (Write's way back for a kid
// the device forgot). "words", with a kid: on that kid's secret words (their
// name was pressed on the home page). Anything else (a click event, say) opens it on its
// first screen, "Who's here?".
export const OpenLoginContext = createContext<(start?: unknown, code?: string, kid?: FamilyKid) => void>(() => {});

// Whether the pop-up is open: the home page asks for the names a device
// knows again once it closes (HomeNames.tsx)
export const LoginIsOpenContext = createContext(false);

export const useOpenLogin = () => useContext(OpenLoginContext);
